import type {
  AvailabilityQuery,
  Closure,
  DayAvailability,
  DayWindow,
  Interval,
  ServiceTiming,
  StaffSchedule,
  StaffTimeProblem,
} from "@/features/scheduling/types";
import {
  addDays,
  dayClock,
  MINUTE_MS,
  todayIn,
  toZoned,
  weekdayOf,
  type DayClock,
  type LocalDate,
} from "@/lib/time";

/**
 * Works out when an appointment can start.
 *
 * The same rules are enforced again by the database when the booking is
 * written (migration 0007): this decides what to offer, that decides what to
 * accept. tests/integration/availability-parity.test.ts compares the two over
 * clock changes.
 *
 * The rules:
 *  - the salon isn't closed that day
 *  - the appointment fits inside one stretch of working hours
 *  - it doesn't run into a break
 *  - buffers included, it doesn't touch leave or another appointment
 *
 * Buffers may run past closing time or into a break. They exist to keep other
 * appointments away, not to shorten the day.
 */

type StaffDay = {
  staffId: string;
  hours: Interval[];
  breaks: Interval[];
  busy: Interval[];
  timeOff: Interval[];
};

/** A visit or some leave, as real time. */
export function asInterval({ startsAt, endsAt }: { startsAt: string; endsAt: string }): Interval {
  return { startsAt: Date.parse(startsAt), endsAt: Date.parse(endsAt) };
}

function overlaps(a: Interval, b: Interval): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

function closureOn(closures: Closure[], date: LocalDate): Closure | undefined {
  return closures.find(({ startsOn, endsOn }) => startsOn <= date && date <= endsOn);
}

/** One person's schedule on one date, as real time. */
function staffDay(staff: StaffSchedule, weekday: number, clock: DayClock): StaffDay {
  const onDate = (windows: DayWindow[]): Interval[] =>
    windows
      .filter((window) => window.weekday === weekday)
      .map(({ startsMin, endsMin }) => ({
        startsAt: clock.toInstant(startsMin),
        endsAt: clock.toInstant(endsMin),
      }));

  return {
    staffId: staff.staffId,
    hours: onDate(staff.hours),
    breaks: onDate(staff.breaks),
    busy: staff.busy,
    timeOff: staff.timeOff ?? [],
  };
}

/** Everything in the way of one start time, worked out only as far as asked. */
function* problemsAt(
  day: StaffDay,
  startsAt: number,
  service: ServiceTiming
): Generator<Exclude<StaffTimeProblem, "closed">> {
  const appointment = {
    startsAt,
    endsAt: startsAt + service.durationMin * MINUTE_MS,
  };
  const occupied = {
    startsAt: appointment.startsAt - service.bufferBeforeMin * MINUTE_MS,
    endsAt: appointment.endsAt + service.bufferAfterMin * MINUTE_MS,
  };

  const withinHours = day.hours.some(
    (window) =>
      window.startsAt <= appointment.startsAt && appointment.endsAt <= window.endsAt
  );
  if (!withinHours) yield "outside-hours";
  if (day.breaks.some((pause) => overlaps(pause, appointment))) yield "break";
  if (day.timeOff.some((leave) => overlaps(leave, occupied))) yield "time-off";
  if (day.busy.some((taken) => overlaps(taken, occupied))) yield "busy";
}

function isFree(day: StaffDay, startsAt: number, service: ServiceTiming): boolean {
  return problemsAt(day, startsAt, service).next().done === true;
}

/**
 * Every start time on offer for `days` days from `from`. Each slot names the
 * people who could take it, so "any professional" and one particular person
 * are the same question with a longer or shorter `staff` list.
 */
export function findAvailability(query: AvailabilityQuery): DayAvailability[] {
  const { timeZone, service, rules, closures, staff, from, days, now } = query;
  const today = todayIn(timeZone, now);
  const lastDate = addDays(today, rules.maxAdvanceDays);
  const earliest = now + rules.minNoticeMin * MINUTE_MS;

  return Array.from({ length: days }, (_, index): DayAvailability => {
    const date = addDays(from, index);
    if (date < today || date > lastDate) {
      return { date, status: "out-of-range", slots: [], reason: null };
    }

    const closure = closureOn(closures, date);
    if (closure) {
      return { date, status: "closed", slots: [], reason: closure.reason };
    }

    const clock = dayClock(date, timeZone);
    const weekday = weekdayOf(date);
    const working = staff
      .map((person) => staffDay(person, weekday, clock))
      .filter(({ hours }) => hours.length > 0);
    if (working.length === 0) {
      return { date, status: "closed", slots: [], reason: null };
    }

    const slots: DayAvailability["slots"] = [];
    for (let minutes = 0; minutes < 1440; minutes += rules.intervalMin) {
      const startsAt = clock.toInstant(minutes);
      if (startsAt < earliest || !clock.exists(minutes)) continue;

      const staffIds = working
        .filter((day) => isFree(day, startsAt, service))
        .map(({ staffId }) => staffId);
      if (staffIds.length > 0) slots.push({ startsAt, staffIds });
    }

    return { date, status: slots.length > 0 ? "open" : "full", slots, reason: null };
  });
}

/**
 * Everything against one person taking an appointment at an exact time,
 * leaving out the rules that only bind customers (notice, how far ahead, the
 * grid). The salon may book anyway; this is what lets it do so knowingly.
 */
export function staffTimeProblems({
  staff,
  closures,
  service,
  startsAt,
  timeZone,
}: {
  staff: StaffSchedule;
  closures: Closure[];
  service: ServiceTiming;
  startsAt: number;
  timeZone: string;
}): StaffTimeProblem[] {
  const { date } = toZoned(startsAt, timeZone);
  const day = staffDay(staff, weekdayOf(date), dayClock(date, timeZone));
  const problems = [...problemsAt(day, startsAt, service)];
  if (!closureOn(closures, date)) return problems;
  // The salon being shut covers whatever the person's own hours would say.
  return ["closed", ...problems.filter((problem) => problem !== "outside-hours")];
}

/** What is left of some stretches of time once others are taken out of them. */
function without(stretches: Interval[], gone: Interval[]): Interval[] {
  return stretches.flatMap((stretch) =>
    gone
      .filter((taken) => overlaps(taken, stretch))
      .reduce(
        (left, taken) =>
          left.flatMap((piece) =>
            [
              { startsAt: piece.startsAt, endsAt: Math.min(piece.endsAt, taken.startsAt) },
              { startsAt: Math.max(piece.startsAt, taken.endsAt), endsAt: piece.endsAt },
            ].filter(({ startsAt, endsAt }) => startsAt < endsAt)
          ),
        [stretch]
      )
  );
}

/** When one person actually works on a date: hours, less breaks and leave. */
export function workingTime({
  staff,
  closures,
  date,
  timeZone,
}: {
  staff: Pick<StaffSchedule, "staffId" | "hours" | "breaks" | "timeOff">;
  closures: Closure[];
  date: LocalDate;
  timeZone: string;
}): Interval[] {
  if (closureOn(closures, date)) return [];
  const day = staffDay({ ...staff, busy: [] }, weekdayOf(date), dayClock(date, timeZone));
  return without(day.hours, [...day.breaks, ...day.timeOff]);
}

/**
 * How much somebody works, and how much of that is taken: a minute counts
 * once however many visits share it, and not at all outside their hours.
 */
export function timeTaken(
  working: Interval[],
  visits: Interval[]
): { workingMin: number; bookedMin: number } {
  const minutesIn = (stretches: Interval[]) =>
    Math.round(
      stretches.reduce((sum, { startsAt, endsAt }) => sum + endsAt - startsAt, 0) / MINUTE_MS
    );
  const workingMin = minutesIn(working);
  return { workingMin, bookedMin: workingMin - minutesIn(without(working, visits)) };
}
