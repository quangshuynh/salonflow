import type { Closure, DayWindow } from "@/features/scheduling/types";
import { WEEK, weekdayName } from "@/features/scheduling/weekdays";
import { formatClock, formatClockRange } from "@/lib/format";
import { addDays, toZoned, weekdayOf, type LocalDate } from "@/lib/time";

/** Whether the salon's doors are open, in the words a passer-by would use. */
export function openingToday({
  hours,
  closures,
  timeZone,
  now,
}: {
  hours: DayWindow[];
  closures: Closure[];
  timeZone: string;
  now: number;
}): { open: boolean; text: string } {
  if (hours.length === 0) return { open: false, text: "Hours by appointment" };

  const { date, minutes } = toZoned(now, timeZone);
  const closureOn = (day: LocalDate) =>
    closures.find(({ startsOn, endsOn }) => startsOn <= day && day <= endsOn);
  const windowsOn = (day: LocalDate) =>
    closureOn(day)
      ? []
      : hours
          .filter(({ weekday }) => weekday === weekdayOf(day))
          .sort((a, b) => a.startsMin - b.startsMin);

  const closed = closureOn(date);
  if (closed) {
    return {
      open: false,
      text: closed.reason ? `Closed today, ${closed.reason}` : "Closed today",
    };
  }

  const today = windowsOn(date);
  const current = today.find(({ startsMin, endsMin }) => startsMin <= minutes && minutes < endsMin);
  if (current) return { open: true, text: `Open until ${formatClock(current.endsMin)}` };
  const later = today.find(({ startsMin }) => startsMin > minutes);
  if (later) return { open: false, text: `Opens today at ${formatClock(later.startsMin)}` };

  for (let ahead = 1; ahead <= 7; ahead += 1) {
    const day = addDays(date, ahead);
    const [first] = windowsOn(day);
    if (first) {
      const name = ahead === 1 ? "tomorrow" : weekdayName(weekdayOf(day));
      return { open: false, text: `Closed, opens ${name} at ${formatClock(first.startsMin)}` };
    }
  }
  return { open: false, text: "Closed" };
}

/** The week from Monday, with nothing listed on days the salon is closed. */
export function weeklyHours(
  hours: DayWindow[]
): { weekday: number; name: string; hours: string[] }[] {
  return WEEK.map((weekday) => ({
    weekday,
    name: weekdayName(weekday),
    hours: hours
      .filter((window) => window.weekday === weekday)
      .sort((a, b) => a.startsMin - b.startsMin)
      .map(({ startsMin, endsMin }) => formatClockRange(startsMin, endsMin)),
  }));
}
