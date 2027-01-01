import "server-only";

import { isOpenStatus, LONGEST_VISIT_MS } from "@/features/appointments/constants";
import { getAppointmentsBetween } from "@/features/appointments/queries";
import { findAvailability, staffTimeProblems } from "@/features/scheduling/availability";
import { getSalonSchedule } from "@/features/scheduling/queries";
import {
  STAFF_TIME_PROBLEMS,
  type Interval,
  type ServiceTiming,
  type Slot,
  type StaffSchedule,
  type StaffTimeProblem,
} from "@/features/scheduling/types";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { formatDay, formatTimeRange } from "@/lib/format";
import { addDays, MINUTE_MS, toZoned, zonedToInstant, type LocalDate } from "@/lib/time";
import type { AppointmentWithRelations, StaffMember } from "@/types";

export type TimeWarning = { problems: StaffTimeProblem[]; message: string };

type Taken = Interval & { appointment: AppointmentWithRelations };
type Leave = Interval & { reason: string | null };
type StaffWeek = Omit<StaffSchedule, "timeOff" | "busy"> & { timeOff: Leave[]; busy: Taken[] };

/** What everyone is doing around some stretch of time. */
async function loadTeam(from: number, to: number, moving?: string) {
  const [settings, schedule, appointments] = await Promise.all([
    getBusinessSettings(),
    getSalonSchedule(from - LONGEST_VISIT_MS, to + LONGEST_VISIT_MS),
    getAppointmentsBetween(from - LONGEST_VISIT_MS, to + LONGEST_VISIT_MS),
  ]);

  const taken = new Map<string, Taken[]>();
  for (const appointment of appointments) {
    // The appointment being moved can't be in its own way.
    if (appointment.id === moving || !isOpenStatus(appointment.status)) continue;
    const { staffId, bufferBeforeMin, bufferAfterMin } = appointment;
    const list = taken.get(staffId) ?? [];
    taken.set(staffId, list);
    list.push({
      appointment,
      startsAt: Date.parse(appointment.startsAt) - bufferBeforeMin * MINUTE_MS,
      endsAt: Date.parse(appointment.endsAt) + bufferAfterMin * MINUTE_MS,
    });
  }

  const scheduleOf = (staffId: string): StaffWeek => {
    const own = schedule.team.find((member) => member.staffId === staffId);
    return {
      staffId,
      hours: own?.hours ?? [],
      breaks: own?.breaks ?? [],
      timeOff: (own?.timeOff ?? []).map(({ reason, startsAt, endsAt }) => ({
        reason,
        startsAt: Date.parse(startsAt),
        endsAt: Date.parse(endsAt),
      })),
      busy: taken.get(staffId) ?? [],
    };
  };
  return { settings, closures: schedule.closures, scheduleOf };
}

/**
 * What stands in the way of somebody taking an appointment, in words. The
 * salon may go ahead regardless, so this has to say enough to decide on:
 * not "conflict", but who is already in the chair and until when.
 */
export async function findTimeWarning({
  member,
  service,
  startsAt,
  moving,
  about = STAFF_TIME_PROBLEMS,
}: {
  member: StaffMember;
  service: ServiceTiming;
  startsAt: number;
  moving?: string;
  /** Only what matters to whoever is asking. */
  about?: readonly StaffTimeProblem[];
}): Promise<TimeWarning | null> {
  const { settings, closures, scheduleOf } = await loadTeam(startsAt, startsAt, moving);
  const { timeZone } = settings;
  const staff = scheduleOf(member.id);
  const problems = staffTimeProblems({ staff, closures, service, startsAt, timeZone }).filter(
    (problem) => about.includes(problem)
  );
  if (problems.length === 0) return null;

  const from = startsAt - service.bufferBeforeMin * MINUTE_MS;
  const until = startsAt + (service.durationMin + service.bufferAfterMin) * MINUTE_MS;
  const inTheWay = (stretch: Interval) => stretch.startsAt < until && from < stretch.endsAt;
  const because = (reason: string | null | undefined) => (reason ? ` (${reason})` : "");

  const explain = (problem: StaffTimeProblem): string => {
    switch (problem) {
      case "closed": {
        const { date } = toZoned(startsAt, timeZone);
        const closure = closures.find(
          ({ startsOn, endsOn }) => startsOn <= date && date <= endsOn
        );
        return `The salon is closed on ${formatDay(date, "long")}${because(closure?.reason)}.`;
      }
      case "outside-hours":
        return `${member.name} doesn't work then.`;
      case "break":
        return `${member.name} is on a break then.`;
      case "time-off":
        return `${member.name} is off then${because(staff.timeOff.find(inTheWay)?.reason)}.`;
      case "busy": {
        const clashes = staff.busy
          .filter(inTheWay)
          .map(
            ({ appointment: { customer, startsAt: start, endsAt: end } }) =>
              `${customer.name}, ${formatTimeRange(start, end, timeZone)}`
          );
        return `${member.name} already has ${clashes.join(", and ")}.`;
      }
    }
  };
  return { problems, message: problems.map(explain).join(" ") };
}

const WEEK = 7;
const WEEKS_AHEAD = 8;

/**
 * Times on a date when at least one of these people is free, and the next
 * date with one if there isn't. Notice and how far ahead customers may book
 * don't bind the salon.
 */
export async function findFreeTimes({
  staffIds,
  service,
  date,
  moving,
}: {
  staffIds: string[];
  service: ServiceTiming;
  date: LocalDate;
  moving?: string;
}): Promise<{ slots: Slot[]; nextDay: LocalDate | null }> {
  if (staffIds.length === 0) return { slots: [], nextDay: null };
  const { timeZone, bookingIntervalMin } = await getBusinessSettings();
  const now = await getNow();

  const look = async (from: LocalDate, days: number) => {
    const { closures, scheduleOf } = await loadTeam(
      zonedToInstant(from, 0, timeZone),
      zonedToInstant(addDays(from, days), 0, timeZone),
      moving
    );
    return findAvailability({
      timeZone,
      service,
      rules: { intervalMin: bookingIntervalMin, minNoticeMin: 0, maxAdvanceDays: 10_000 },
      closures,
      staff: staffIds.map(scheduleOf),
      from,
      days,
      now,
    });
  };

  const [{ slots }] = await look(date, 1);
  if (slots.length > 0) return { slots, nextDay: null };
  for (let week = 0; week < WEEKS_AHEAD; week += 1) {
    const days = await look(addDays(date, 1 + week * WEEK), WEEK);
    const open = days.find(({ status }) => status === "open");
    if (open) return { slots: [], nextDay: open.date };
  }
  return { slots: [], nextDay: null };
}
