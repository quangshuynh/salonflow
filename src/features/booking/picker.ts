import type { BookableDay } from "@/features/booking/types";
import { addDays, daysBetween, toZoned, weekdayOf, type LocalDate } from "@/lib/time";

/** The calendar customers pick a day from: four weeks at a time, from a Monday. */
export const PICKER_DAYS = 28;

export function weekStart(date: LocalDate): LocalDate {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/** The first day of each page, up to the last day bookings are taken for. */
export function pickerPages(today: LocalDate, maxAdvanceDays: number): LocalDate[] {
  const last = addDays(today, maxAdvanceDays);
  const pages: LocalDate[] = [];
  for (let start = weekStart(today); start <= last; start = addDays(start, PICKER_DAYS)) {
    pages.push(start);
  }
  return pages;
}

export function pageContaining(pages: LocalDate[], date: LocalDate): LocalDate {
  const index = Math.floor(daysBetween(pages[0], date) / PICKER_DAYS);
  return pages[Math.min(Math.max(index, 0), pages.length - 1)];
}

export function firstOpenDay(days: BookableDay[]): LocalDate | null {
  return days.find(({ status }) => status === "open")?.date ?? null;
}

/** The next day down (1) or up (-1) the same column that has something free. */
export function dayInColumn(
  days: BookableDay[],
  from: LocalDate,
  direction: 1 | -1
): LocalDate | null {
  const start = days.findIndex(({ date }) => date === from);
  if (start < 0) return null;
  for (let index = start + 7 * direction; days[index]; index += 7 * direction) {
    if (days[index].status === "open") return days[index].date;
  }
  return null;
}

const PARTS = [
  { name: "Morning", until: 12 * 60 },
  { name: "Afternoon", until: 17 * 60 },
  { name: "Evening", until: Infinity },
] as const;

export type PartOfDay = { name: (typeof PARTS)[number]["name"]; times: string[] };

/** A day's times under the headings people think in. */
export function partsOfDay(times: string[], timeZone: string): PartOfDay[] {
  const parts: PartOfDay[] = PARTS.map(({ name }) => ({ name, times: [] }));
  for (const time of times) {
    const { minutes } = toZoned(Date.parse(time), timeZone);
    parts[PARTS.findIndex(({ until }) => minutes < until)].times.push(time);
  }
  return parts.filter((part) => part.times.length > 0);
}
