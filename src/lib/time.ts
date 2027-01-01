/**
 * Conversions between instants and a salon's wall clock.
 *
 * Every schedule in the product is a wall-clock rule ("open at 9"), while
 * every appointment is an instant. Which instant "9 AM on Sunday" means
 * depends on the salon's time zone and, twice a year, on which side of a
 * clock change it falls — never on where the server or the visitor is.
 *
 * PostgreSQL makes the same conversion when it re-validates a booking, so
 * `zonedToInstant` follows its rules for local times that are skipped or
 * repeated. The tests pin that against real server output.
 */

/** A calendar date in some time zone: "YYYY-MM-DD". Compares as a string. */
export type LocalDate = string;

export type ZonedTime = {
  date: LocalDate;
  /** Minutes after local midnight. */
  minutes: number;
};

export const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** Same shape the database accepts; excludes offsets such as "+05:00". */
const ZONE_NAME = /^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/;

const clocks = new Map<string, Intl.DateTimeFormat>();

/** Building a formatter costs far more than using one. */
function clockFor(timeZone: string): Intl.DateTimeFormat {
  let clock = clocks.get(timeZone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    clocks.set(timeZone, clock);
  }
  return clock;
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!ZONE_NAME.test(timeZone)) return false;
  try {
    clockFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** What a salon has until it chooses a zone. Nobody lives in this one. */
export const UNSET_TIME_ZONE = "UTC";

/** Every zone somebody might live in, as "Region/City". */
export function timeZones(): string[] {
  return Intl.supportedValuesOf("timeZone").filter(
    (zone) => isValidTimeZone(zone) && !zone.startsWith("Etc/")
  );
}

/** The wall clock at an instant, written as if it were UTC. */
function wallClockAt(instant: number, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const { type, value } of clockFor(timeZone).formatToParts(instant)) {
    if (type !== "literal") parts[type] = Number(value);
  }
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
}

function offsetAt(instant: number, timeZone: string): number {
  // Formatters drop milliseconds, so compare whole seconds.
  return wallClockAt(instant, timeZone) - Math.floor(instant / 1000) * 1000;
}

function utcMidnight(date: LocalDate): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function toDate(utc: number): LocalDate {
  return new Date(utc).toISOString().slice(0, 10);
}

/**
 * The instant a wall-clock time refers to. `minutes` may be 1440, meaning
 * midnight at the end of `date`.
 *
 * A time the clocks skip is read with the offset from before the change; one
 * they repeat means the second occurrence.
 */
export function zonedToInstant(
  date: LocalDate,
  minutes: number,
  timeZone: string
): number {
  const wall = utcMidnight(date) + minutes * MINUTE_MS;
  // No zone is a full day from UTC, so these sit safely either side.
  const before = offsetAt(wall - DAY_MS, timeZone);
  const after = offsetAt(wall + DAY_MS, timeZone);
  if (before === after) return wall - before;

  const viaAfter = wall - after;
  return offsetAt(viaAfter, timeZone) === after ? viaAfter : wall - before;
}

/** What the wall clock shows at an instant. */
export function toZoned(instant: number, timeZone: string): ZonedTime {
  const wall = wallClockAt(instant, timeZone);
  const date = toDate(wall);
  return { date, minutes: Math.floor((wall - utcMidnight(date)) / MINUTE_MS) };
}

export function todayIn(timeZone: string, now: number = Date.now()): LocalDate {
  return toZoned(now, timeZone).date;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return toDate(utcMidnight(date) + days * DAY_MS);
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((utcMidnight(to) - utcMidnight(from)) / DAY_MS);
}

/** 0 is Sunday, as in SQL's extract(dow) and JavaScript's getDay(). */
export function weekdayOf(date: LocalDate): number {
  return new Date(utcMidnight(date)).getUTCDay();
}

export function isLocalDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(utcMidnight(value)) &&
    // Rejects 2026-02-30, which Date.parse would roll over in some engines.
    toDate(utcMidnight(value)) === value
  );
}

/** Minutes after midnight for a time input's "14:05". */
export function clockToMinutes(clock: string): number {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

export function minutesToClock(minutes: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export type DayClock = {
  toInstant: (minutes: number) => number;
  /** False for wall-clock times the clocks skip that day. */
  exists: (minutes: number) => boolean;
};

/**
 * Conversions for one date. On the ~363 days a year without a clock change
 * they are plain arithmetic, which is what makes it cheap to look at every
 * possible start time across weeks of availability.
 */
export function dayClock(date: LocalDate, timeZone: string): DayClock {
  const midnight = utcMidnight(date);
  const before = offsetAt(midnight - DAY_MS, timeZone);
  const after = offsetAt(midnight + 2 * DAY_MS, timeZone);

  if (before === after) {
    return {
      toInstant: (minutes) => midnight + minutes * MINUTE_MS - before,
      exists: () => true,
    };
  }

  return {
    toInstant: (minutes) => zonedToInstant(date, minutes, timeZone),
    exists: (minutes) => {
      const back = toZoned(zonedToInstant(date, minutes, timeZone), timeZone);
      return back.date === date && back.minutes === minutes;
    },
  };
}
