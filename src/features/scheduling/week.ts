import type { DayWindow } from "@/features/scheduling/types";
import { clockToMinutes, minutesToClock } from "@/lib/time";
import { weekSchema } from "@/lib/validations/schedule";

/** One stretch of a weekday as somebody types it; either time may be empty. */
export type WeekRow = { weekday: number; start: string; end: string };

const DAY_MIN = 1440;
const MISSING = "Fill in both times, or remove this row";

const inOrder = (a: DayWindow, b: DayWindow) =>
  a.weekday - b.weekday || a.startsMin - b.startsMin;

export function toRows(windows: DayWindow[]): WeekRow[] {
  return [...windows].sort(inOrder).map(({ weekday, startsMin, endsMin }) => ({
    weekday,
    start: minutesToClock(startsMin),
    // The end of the day is midnight, which a clock shows as its start.
    end: minutesToClock(endsMin % DAY_MIN),
  }));
}

/** What the rows amount to, or what is wrong with them by row. */
export function checkWeek(rows: WeekRow[]): {
  windows?: DayWindow[];
  errors: Record<number, string>;
} {
  const errors: Record<number, string> = {};
  const complete = rows.flatMap(({ weekday, start, end }, index) => {
    if (!start || !end) {
      errors[index] = MISSING;
      return [];
    }
    const window = {
      weekday,
      startsMin: clockToMinutes(start),
      endsMin: clockToMinutes(end) || DAY_MIN,
    };
    return [{ index, window }];
  });

  const parsed = weekSchema.safeParse(complete.map(({ window }) => window));
  for (const { path, message } of parsed.error?.issues ?? []) {
    const { index } = complete[typeof path[0] === "number" ? path[0] : complete.length - 1];
    errors[index] ??= message;
  }
  if (!parsed.success || Object.keys(errors).length > 0) return { errors };
  return { windows: parsed.data.sort(inOrder), errors };
}

/** Gives every other day in use the same times as this one. Days off stay off. */
export function copyDay(rows: WeekRow[], weekday: number): WeekRow[] {
  const model = rows.filter((row) => row.weekday === weekday);
  const days = [...new Set(rows.map((row) => row.weekday))].sort((a, b) => a - b);
  return days.flatMap((day) => model.map((row) => ({ ...row, weekday: day })));
}
