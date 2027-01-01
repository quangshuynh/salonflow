import type { TimeOff } from "@/features/scheduling/types";
import { formatDays, formatTime, formatTimeRange } from "@/lib/format";
import { addDays, toZoned } from "@/lib/time";

/** When somebody is away: dates for whole days, times for anything less. */
export function describeTimeOff(
  { startsAt, endsAt }: Pick<TimeOff, "startsAt" | "endsAt">,
  timeZone: string
): string {
  const from = toZoned(Date.parse(startsAt), timeZone);
  const to = toZoned(Date.parse(endsAt), timeZone);
  // It ends at the midnight after the last whole day.
  if (from.minutes === 0 && to.minutes === 0) {
    return formatDays(from.date, addDays(to.date, -1));
  }
  if (from.date === to.date) {
    return `${formatDays(from.date, to.date)}, ${formatTimeRange(startsAt, endsAt, timeZone)}`;
  }
  const say = (instant: string, { date }: { date: string }) =>
    `${formatDays(date, date)} at ${formatTime(instant, timeZone)}`;
  return `${say(startsAt, from)} to ${say(endsAt, to)}`;
}
