const NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** Weekdays in the order they are shown; Sunday is 0. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;

export function weekdayName(weekday: number): string {
  return NAMES[weekday];
}
