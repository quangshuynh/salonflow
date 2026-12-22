import type { LocalDate } from "@/lib/time";

/**
 * How times, dates and money are written.
 *
 * Every instant is shown on the salon's own clock, so each of these asks for
 * a time zone rather than falling back to wherever the code happens to run:
 * a server in Virginia and a phone in Lisbon must both say 2:00 PM.
 */

type Instant = string | number;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(options);
  let found = formatters.get(key);
  if (!found) {
    found = new Intl.DateTimeFormat("en-US", options);
    formatters.set(key, found);
  }
  return found;
}

function write(instant: Instant, options: Intl.DateTimeFormatOptions): string {
  // Runtimes disagree about the space before AM and PM; hydration minds.
  return formatter(options).format(new Date(instant)).replace(/[\u202f\u00a0]/g, " ");
}

/** "2:00 PM" */
export function formatTime(instant: Instant, timeZone: string): string {
  return write(instant, { hour: "numeric", minute: "2-digit", timeZone });
}

/** "2:00 – 2:45 PM" */
export function formatTimeRange(startsAt: Instant, endsAt: Instant, timeZone: string): string {
  return joinRange(formatTime(startsAt, timeZone), formatTime(endsAt, timeZone));
}

function joinRange(start: string, end: string): string {
  const half = start.slice(-3);
  return end.endsWith(half) ? `${start.slice(0, -3)} – ${end}` : `${start} – ${end}`;
}

/** "Jun 16, 2026" */
export function formatDate(instant: Instant, timeZone: string): string {
  return write(instant, { month: "short", day: "numeric", year: "numeric", timeZone });
}

/** "Tue, Jun 16", "Tuesday, June 16" or "Tuesday, June 16, 2026" */
export function formatDay(
  date: LocalDate,
  style: "short" | "long" | "full" = "short"
): string {
  const width = style === "short" ? "short" : "long";
  return write(`${date}T00:00:00Z`, {
    weekday: width,
    month: width,
    day: "numeric",
    ...(style === "full" ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/** "June 15 – 21, 2026", with only as much said twice as has to be. */
export function formatDays(from: LocalDate, to: LocalDate): string {
  const say = (date: LocalDate, options: Intl.DateTimeFormatOptions) =>
    write(`${date}T00:00:00Z`, { ...options, timeZone: "UTC" });
  const whole = { month: "long", day: "numeric", year: "numeric" } as const;
  if (from === to) return say(to, whole);
  const [year, month] = [from.slice(0, 4) === to.slice(0, 4), from.slice(0, 7) === to.slice(0, 7)];
  const start = say(from, year ? { month: "long", day: "numeric" } : whole);
  const end = month ? `${Number(to.slice(8))}, ${to.slice(0, 4)}` : say(to, whole);
  return `${start} – ${end}`;
}

/** "9:00 AM" from minutes after midnight. */
export function formatClock(minutes: number): string {
  if (minutes >= 1440) return "midnight";
  return write(minutes * 60_000, { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}

/** "10 AM" or "10:15 AM", where there isn't room for more. */
export function formatClockBrief(minutes: number): string {
  return formatClock(minutes).replace(":00", "");
}

/** "9:00 AM – 12:00 PM" from minutes after midnight. */
export function formatClockRange(startsMin: number, endsMin: number): string {
  return joinRange(formatClock(startsMin), formatClock(endsMin));
}

/** "Pacific Time" */
export function zoneLabel(timeZone: string, at: number): string {
  const named = (timeZoneName: "longGeneric" | "long") =>
    formatter({ timeZone, timeZoneName })
      .formatToParts(at)
      .find(({ type }) => type === "timeZoneName")?.value;
  const everyday = named("longGeneric");
  // Zones nobody has an everyday name for come back as an offset.
  return (everyday?.startsWith("GMT") ? named("long") : everyday) ?? timeZone;
}

/** "$55", or "$45.50" when there are cents. */
export function formatMoney(amount: number): string {
  const cents = Math.round(amount * 100);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** "1 hr 30 min", for how long a service takes. */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** "24 hours" or "2 days", for how much notice something needs. */
export function formatWait(minutes: number): string {
  const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;
  if (minutes >= 2880 && minutes % 1440 === 0) return plural(minutes / 1440, "day");
  if (minutes >= 60 && minutes % 60 === 0) return plural(minutes / 60, "hour");
  return plural(minutes, "minute");
}

/** "3 appointments", "1 appointment" */
export function countOf(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

/** What dials a number, for a link: "tel:5550102030;ext=12". */
export function telHref(phone: string): string {
  const [number, extension] = phone.split("x").map((part) => part.replace(/[^\d+]/g, ""));
  return `tel:${number}${extension ? `;ext=${extension}` : ""}`;
}

/** With a full stop, unless it ends in a name that has one, like "Glow & Co." */
export function sentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}
