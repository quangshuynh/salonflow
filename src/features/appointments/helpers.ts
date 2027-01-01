import { isOpenStatus } from "@/features/appointments/constants";
import type { Interval, ServiceTiming } from "@/features/scheduling/types";
import { MINUTE_MS, toZoned, type LocalDate } from "@/lib/time";
import type { Appointment, AppointmentWithRelations } from "@/types";

/** Pure functions over appointments, safe to import from client components. */

/** An appointment as somebody saw it when they decided what to do with it. */
export type SeenAppointment = Pick<Appointment, "status" | "startsAt" | "staffId">;

export function seenAs({ status, startsAt, staffId }: SeenAppointment): SeenAppointment {
  return { status, startsAt, staffId };
}

/** Whether it is still what they saw. */
export function isAsSeen(current: SeenAppointment, seen: SeenAppointment): boolean {
  return (
    current.status === seen.status &&
    current.staffId === seen.staffId &&
    Date.parse(current.startsAt) === Date.parse(seen.startsAt)
  );
}

/** What it was booked as, which its service may have moved on from. */
export function timingOf({
  startsAt,
  endsAt,
  bufferBeforeMin,
  bufferAfterMin,
}: Appointment): ServiceTiming {
  const durationMin = (Date.parse(endsAt) - Date.parse(startsAt)) / MINUTE_MS;
  return { durationMin, bufferBeforeMin, bufferAfterMin };
}

/**
 * Whether the customer asked for whoever they are with, once the salon has
 * put them with `staffId`. Having asked for somebody else says nothing of
 * the kind.
 */
export function stillRequested(
  { staffId: before, staffRequested }: Pick<Appointment, "staffId" | "staffRequested">,
  staffId: string
): boolean | null {
  return staffRequested && staffId !== before ? null : staffRequested;
}

/** A stretch of one day, in minutes after midnight on the salon's clock. */
export type DaySpan = { startsMin: number; endsMin: number };

export type PlacedAppointment = DaySpan & {
  appointment: AppointmentWithRelations;
  /** Which of `lanes` side-by-side columns it goes in, from 0. */
  lane: number;
  lanes: number;
};

const DAY_MIN = 1440;
const HOUR_MIN = 60;

export type ListOrder = "soonest first" | "latest first";

/** Appointments under the date they fall on where the salon is. */
export function groupByDay(
  appointments: AppointmentWithRelations[],
  timeZone: string,
  order: ListOrder = "soonest first"
): { date: LocalDate; appointments: AppointmentWithRelations[] }[] {
  const days = new Map<LocalDate, AppointmentWithRelations[]>();
  const forwards = order === "soonest first" ? 1 : -1;
  const inOrder = appointments.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt) * forwards);
  for (const appointment of inOrder) {
    const { date } = toZoned(Date.parse(appointment.startsAt), timeZone);
    const day = days.get(date);
    if (day) day.push(appointment);
    else days.set(date, [appointment]);
  }
  return [...days].map(([date, list]) => ({ date, appointments: list }));
}

/**
 * What a customer still has ahead of them, the next one first, and what is
 * behind them, the latest first. Today counts as ahead until it is over, but
 * a visit that is done or called off never does.
 */
export function splitVisits(
  appointments: AppointmentWithRelations[],
  startOfToday: number
): { upcoming: AppointmentWithRelations[]; past: AppointmentWithRelations[] } {
  const inOrder = [...appointments].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const isAhead = ({ status, startsAt }: AppointmentWithRelations) =>
    isOpenStatus(status) && Date.parse(startsAt) >= startOfToday;
  return {
    upcoming: inOrder.filter(isAhead),
    past: inOrder.filter((appointment) => !isAhead(appointment)).reverse(),
  };
}

/** The part of an interval that falls on a date, or null if none does. */
export function spanOnDay(
  { startsAt, endsAt }: Interval,
  date: LocalDate,
  timeZone: string
): DaySpan | null {
  const from = toZoned(startsAt, timeZone);
  const to = toZoned(endsAt, timeZone);
  if (to.date < date || from.date > date) return null;
  const startsMin = from.date < date ? 0 : from.minutes;
  const endsMin = to.date > date ? DAY_MIN : to.minutes;
  return endsMin > startsMin ? { startsMin, endsMin } : null;
}

/**
 * Where each appointment goes in one person's column for a day. Overlapping
 * ones share the width; the rest keep all of it, so one clash in the morning
 * doesn't squeeze the whole day.
 */
export function placeOnDay(
  appointments: AppointmentWithRelations[],
  date: LocalDate,
  timeZone: string
): PlacedAppointment[] {
  const spans = appointments
    .flatMap((appointment) => {
      const span = spanOnDay(
        { startsAt: Date.parse(appointment.startsAt), endsAt: Date.parse(appointment.endsAt) },
        date,
        timeZone
      );
      return span ? [{ appointment, ...span }] : [];
    })
    .sort((a, b) => a.startsMin - b.startsMin || b.endsMin - a.endsMin);

  const placed: PlacedAppointment[] = [];
  let clash: PlacedAppointment[] = [];
  /** When each lane of the current clash is next free. */
  let laneEnds: number[] = [];

  const settle = () => {
    for (const item of clash) item.lanes = laneEnds.length;
    clash = [];
    laneEnds = [];
  };

  for (const span of spans) {
    if (laneEnds.every((end) => end <= span.startsMin)) settle();
    const free = laneEnds.findIndex((end) => end <= span.startsMin);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = span.endsMin;
    const item = { ...span, lane, lanes: 1 };
    clash.push(item);
    placed.push(item);
  }
  settle();
  return placed;
}

const ORDINARY_DAY = { from: 9, to: 18 };

/** Whole hours that take in opening hours and everything booked. */
export function visibleHours(open: DaySpan[], booked: DaySpan[]): { from: number; to: number } {
  const all = [...open, ...booked];
  if (all.length === 0) return ORDINARY_DAY;
  return {
    from: Math.floor(Math.min(...all.map(({ startsMin }) => startsMin)) / HOUR_MIN),
    to: Math.ceil(Math.max(...all.map(({ endsMin }) => endsMin)) / HOUR_MIN),
  };
}

/** What is left between two times once working time is taken out. */
export function offHours(working: DaySpan[], fromMin: number, toMin: number): DaySpan[] {
  const gaps: DaySpan[] = [];
  let reached = fromMin;
  for (const { startsMin, endsMin } of [...working].sort((a, b) => a.startsMin - b.startsMin)) {
    if (startsMin > reached) gaps.push({ startsMin: reached, endsMin: Math.min(startsMin, toMin) });
    reached = Math.max(reached, endsMin);
  }
  if (reached < toMin) gaps.push({ startsMin: reached, endsMin: toMin });
  return gaps.filter(({ startsMin, endsMin }) => startsMin < endsMin);
}
