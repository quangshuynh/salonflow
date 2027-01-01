import { isOpenStatus } from "@/features/appointments/constants";
import { asInterval, timeTaken, workingTime } from "@/features/scheduling/availability";
import type { SalonSchedule } from "@/features/scheduling/types";
import {
  addDays,
  toZoned,
  todayIn,
  zonedToInstant,
  type LocalDate,
} from "@/lib/time";
import type { AppointmentWithRelations, StaffMember } from "@/types";

/**
 * What the numbers mean, in one place:
 *  - revenue is what completed visits were charged when they were booked, so
 *    changing a price later doesn't rewrite the past
 *  - a visit belongs to the salon's own date
 *  - a visit still to come is neither completed nor missed, so it is left out
 *    of the rate
 *  - a visit that is over counts for nothing until somebody marks it, so how
 *    many of those there are has to be said
 */

export type Totals = {
  revenue: number;
  completed: number;
  cancelled: number;
  noShows: number;
  /** Null until something has been completed. */
  averageTicket: number | null;
  /** Completed as a share of everything finished; null until something has. */
  completionRate: number | null;
  /** Completed visits that were booked online. */
  online: number;
};

export type DailyPerformance = {
  date: LocalDate;
  revenue: number;
  /** Completed visits. */
  appointments: number;
};

export type ServicePerformance = {
  id: string;
  name: string;
  bookings: number;
  revenue: number;
};

export type StaffPerformance = {
  member: StaffMember;
  bookings: number;
  revenue: number;
  /**
   * Time they were there to be booked, since they joined: hours, less breaks
   * and leave. None once they have left, since nobody wrote down when.
   */
  workingMin: number;
  /** How much of that completed and upcoming visits take. */
  bookedMin: number;
};

export type Report = {
  from: LocalDate;
  to: LocalDate;
  totals: Totals;
  /** The same number of days before, or null if there is nothing to compare with. */
  previous: Totals | null;
  /** Visits before today that nobody has marked as completed or missed. */
  unmarked: number;
  daily: DailyPerformance[];
  services: ServicePerformance[];
  staff: StaffPerformance[];
};

/** How many days a report can cover. Whole weeks, so every weekday counts equally. */
export const REPORT_PERIODS = [7, 28, 91] as const;
export type ReportDays = (typeof REPORT_PERIODS)[number];

/**
 * The last `days` days, today included, and the same number before them. Today
 * is rarely over, so the earlier stretch stops at the same time of day.
 */
export function reportPeriod(now: number, days: ReportDays, timeZone: string) {
  const { minutes } = toZoned(now, timeZone);
  const today = todayIn(timeZone, now);
  const from = addDays(today, 1 - days);
  const previousTo = addDays(today, -days);
  return {
    from,
    start: zonedToInstant(from, 0, timeZone),
    end: zonedToInstant(addDays(today, 1), 0, timeZone),
    previousFrom: addDays(from, -days),
    previousTo,
    previousStart: zonedToInstant(addDays(from, -days), 0, timeZone),
    previousEnd: zonedToInstant(previousTo, minutes, timeZone),
  };
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const priceOf = (appointments: AppointmentWithRelations[]) =>
  // In cents, so a long list of prices doesn't drift.
  sum(appointments.map(({ price }) => Math.round(price * 100))) / 100;
const withStatus = (
  appointments: AppointmentWithRelations[],
  ...statuses: AppointmentWithRelations["status"][]
) => appointments.filter(({ status }) => statuses.includes(status));

function totalsOf(appointments: AppointmentWithRelations[]): Totals {
  const completed = withStatus(appointments, "completed");
  const cancelled = withStatus(appointments, "cancelled").length;
  const noShows = withStatus(appointments, "no-show").length;
  const finished = completed.length + cancelled + noShows;
  const revenue = priceOf(completed);
  return {
    revenue,
    completed: completed.length,
    cancelled,
    noShows,
    averageTicket: completed.length > 0 ? revenue / completed.length : null,
    completionRate: finished > 0 ? completed.length / finished : null,
    online: completed.filter(({ source }) => source === "online").length,
  };
}

/** Collects appointments under a key, in the order the keys first appear. */
function groupBy(
  appointments: AppointmentWithRelations[],
  keyOf: (appointment: AppointmentWithRelations) => string
): Map<string, AppointmentWithRelations[]> {
  const groups = new Map<string, AppointmentWithRelations[]>();
  for (const appointment of appointments) {
    const key = keyOf(appointment);
    const group = groups.get(key);
    if (group) group.push(appointment);
    else groups.set(key, [appointment]);
  }
  return groups;
}

export function buildReport({
  current,
  previous,
  from,
  days,
  timeZone,
  team,
  schedule,
}: {
  /** Everything booked in the period, whatever became of it. */
  current: AppointmentWithRelations[];
  /** The same for the period before. */
  previous: AppointmentWithRelations[];
  from: LocalDate;
  days: number;
  timeZone: string;
  team: StaffMember[];
  schedule: SalonSchedule;
}): Report {
  const dates = Array.from({ length: days }, (_, index) => addDays(from, index));
  const today = dates[dates.length - 1];
  const dateOf = (instant: string) => toZoned(Date.parse(instant), timeZone).date;
  const completed = withStatus(current, "completed");

  const byDate = groupBy(completed, ({ startsAt }) => dateOf(startsAt));
  const byService = groupBy(completed, ({ service }) => service.id);
  const byStaff = groupBy(current, ({ staff }) => staff.id);

  const staff = team
    .filter(({ id, isActive }) => isActive || byStaff.has(id))
    .map((member): StaffPerformance => {
      const own = byStaff.get(member.id) ?? [];
      const done = withStatus(own, "completed");
      const times = member.isActive && schedule.team.find(({ staffId }) => staffId === member.id);
      const joined = dateOf(member.createdAt);
      const working = times
        ? dates
            .filter((date) => date >= joined)
            .flatMap((date) =>
              workingTime({
                staff: { ...times, timeOff: times.timeOff.map(asInterval) },
                closures: schedule.closures,
                date,
                timeZone,
              })
            )
        : [];
      return {
        member,
        bookings: done.length,
        revenue: priceOf(done),
        ...timeTaken(
          working,
          withStatus(own, "completed", "confirmed", "pending").map(asInterval)
        ),
      };
    })
    .sort((a, b) => b.revenue - a.revenue || a.member.name.localeCompare(b.member.name));

  return {
    from,
    to: today,
    totals: totalsOf(current),
    previous: previous.length > 0 ? totalsOf(previous) : null,
    unmarked: current.filter(
      ({ status, startsAt }) => isOpenStatus(status) && dateOf(startsAt) < today
    ).length,
    daily: dates.map((date) => ({
      date,
      revenue: priceOf(byDate.get(date) ?? []),
      appointments: byDate.get(date)?.length ?? 0,
    })),
    services: [...byService.values()]
      .map((visits) => ({
        id: visits[0].service.id,
        name: visits[0].service.name,
        bookings: visits.length,
        revenue: priceOf(visits),
      }))
      .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)),
    staff,
  };
}

export type ChartBar = { from: LocalDate; to: LocalDate; revenue: number; appointments: number };

/** Past this many days, a bar each is too many to read. */
const MOST_DAILY_BARS = 31;

/** What the takings chart draws: days, or whole weeks for a longer report. */
export function chartBars(daily: DailyPerformance[]): ChartBar[] {
  const size = daily.length > MOST_DAILY_BARS ? 7 : 1;
  return Array.from({ length: Math.ceil(daily.length / size) }, (_, index) => {
    const days = daily.slice(index * size, (index + 1) * size);
    return {
      from: days[0].date,
      to: days[days.length - 1].date,
      revenue: sum(days.map(({ revenue }) => Math.round(revenue * 100))) / 100,
      appointments: sum(days.map(({ appointments }) => appointments)),
    };
  });
}

/** "12% up from $1,240", or as much of that as makes sense. */
export function describeChange(
  now: number | null,
  before: number | null | undefined,
  say: (value: number) => string
): string | undefined {
  if (before === null || before === undefined) return undefined;
  if (now === null) return `Was ${say(before)}`;
  if (now === before) return "Same as before";
  const direction = now > before ? "up" : "down";
  const percent = before === 0 ? 0 : Math.round((Math.abs(now - before) / before) * 100);
  return percent === 0
    ? `${direction === "up" ? "Up" : "Down"} from ${say(before)}`
    : `${percent}% ${direction} from ${say(before)}`;
}

export type DaySummary = {
  /** Taken so far. */
  revenue: number;
  /** What the rest of the day's bookings are worth. */
  stillBooked: number;
  /** Everything not cancelled or missed. */
  appointments: number;
  /** Not started yet. */
  toCome: number;
};

export function summariseDay(
  appointments: AppointmentWithRelations[],
  now: number
): DaySummary {
  const open = withStatus(appointments, "pending", "confirmed");
  const completed = withStatus(appointments, "completed");
  return {
    revenue: priceOf(completed),
    stillBooked: priceOf(open),
    appointments: open.length + completed.length,
    toCome: open.filter(({ startsAt }) => Date.parse(startsAt) > now).length,
  };
}
