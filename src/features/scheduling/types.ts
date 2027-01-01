import type { LocalDate } from "@/lib/time";

/** A stretch of a weekday on the salon's wall clock, end exclusive. */
export type DayWindow = {
  /** 0 is Sunday. */
  weekday: number;
  startsMin: number;
  endsMin: number;
};

/** A stretch of real time in epoch milliseconds, end exclusive. */
export type Interval = {
  startsAt: number;
  endsAt: number;
};

/** Whole days the salon is shut, both ends included. */
export type Closure = {
  startsOn: LocalDate;
  endsOn: LocalDate;
  reason: string | null;
};

export type StaffSchedule = {
  staffId: string;
  /** The hours this person actually works, whoever they come from. */
  hours: DayWindow[];
  breaks: DayWindow[];
  /** Appointments, each including its own buffers. */
  busy: Interval[];
  /**
   * Leave and blocked time. Kept apart from `busy` only where the salon needs
   * to be told which it is; the public schedule merges the two.
   */
  timeOff?: Interval[];
};

export type ServiceTiming = {
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
};

export type BookingRules = {
  intervalMin: number;
  minNoticeMin: number;
  maxAdvanceDays: number;
};

export type AvailabilityQuery = {
  timeZone: string;
  service: ServiceTiming;
  rules: BookingRules;
  closures: Closure[];
  /** Everyone who can perform the service. */
  staff: StaffSchedule[];
  from: LocalDate;
  days: number;
  now: number;
};

export type Slot = {
  startsAt: number;
  staffIds: string[];
};

/**
 * - `open`: at least one time is left
 * - `full`: the salon works that day, but nothing is left to book
 * - `closed`: nobody works that day
 * - `out-of-range`: past, or further ahead than the salon takes bookings
 */
export type DayStatus = "open" | "full" | "closed" | "out-of-range";

export type DayAvailability = {
  date: LocalDate;
  status: DayStatus;
  slots: Slot[];
  /** Why the salon is closed, when it said. */
  reason: string | null;
};

/** Why one person can't take an appointment at a given time. */
export const STAFF_TIME_PROBLEMS = [
  "closed",
  "outside-hours",
  "break",
  "time-off",
  "busy",
] as const;
export type StaffTimeProblem = (typeof STAFF_TIME_PROBLEMS)[number];

export type TimeOff = {
  id: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
};

/** One person's working pattern and leave, as the salon sees it. */
export type TeamSchedule = {
  staffId: string;
  /** The hours they actually work, whoever sets them. */
  hours: DayWindow[];
  breaks: DayWindow[];
  timeOff: TimeOff[];
};

export type SalonSchedule = {
  /** When the salon is open. */
  hours: DayWindow[];
  closures: (Closure & { id: string })[];
  team: TeamSchedule[];
};
