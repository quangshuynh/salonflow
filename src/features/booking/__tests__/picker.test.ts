import { describe, expect, it } from "vitest";

import {
  dayInColumn,
  firstOpenDay,
  pageContaining,
  partsOfDay,
  pickerPages,
  weekStart,
} from "@/features/booking/picker";
import type { BookableDay } from "@/features/booking/types";
import { addDays } from "@/lib/time";

const days = (from: string, pattern: string): BookableDay[] =>
  [...pattern].map((mark, index) => ({
    date: addDays(from, index),
    status: mark === "o" ? "open" : mark === "f" ? "full" : "closed",
    reason: null,
    times: mark === "o" ? ["2026-06-17T21:00:00.000Z"] : [],
  }));

describe("weekStart", () => {
  it("is the Monday on or before a day", () => {
    expect(weekStart("2026-06-17")).toBe("2026-06-15");
    expect(weekStart("2026-06-15")).toBe("2026-06-15");
    expect(weekStart("2026-06-21")).toBe("2026-06-15");
  });
});

describe("pickerPages", () => {
  // Wednesday June 17; 60 days ahead is Sunday August 16.
  const pages = pickerPages("2026-06-17", 60);

  it("covers every bookable day in four-week pages from this week's Monday", () => {
    expect(pages).toEqual(["2026-06-15", "2026-07-13", "2026-08-10"]);
  });

  it("stops at the page that holds the last bookable day", () => {
    expect(pickerPages("2026-06-17", 25)).toEqual(["2026-06-15"]);
    expect(pickerPages("2026-06-17", 26)).toEqual(["2026-06-15", "2026-07-13"]);
  });

  it("finds the page a day is on", () => {
    expect(pageContaining(pages, "2026-06-15")).toBe("2026-06-15");
    expect(pageContaining(pages, "2026-07-12")).toBe("2026-06-15");
    expect(pageContaining(pages, "2026-07-13")).toBe("2026-07-13");
    // Out of range falls back to an end rather than to nothing.
    expect(pageContaining(pages, "2020-01-01")).toBe("2026-06-15");
    expect(pageContaining(pages, "2030-01-01")).toBe("2026-08-10");
  });
});

describe("moving around the calendar", () => {
  const month = days("2026-06-15", "cccooof" + "foooooc" + "ccccccc" + "ooooooo");

  it("opens on the first day with something free", () => {
    expect(firstOpenDay(month)).toBe("2026-06-18");
    expect(firstOpenDay(days("2026-06-15", "cff"))).toBeNull();
  });

  it("goes up and down a column, over weeks that have nothing", () => {
    expect(dayInColumn(month, "2026-06-18", 1)).toBe("2026-06-25");
    expect(dayInColumn(month, "2026-06-25", 1)).toBe("2026-07-09");
    expect(dayInColumn(month, "2026-07-09", -1)).toBe("2026-06-25");
  });

  it("stays put at the edge", () => {
    expect(dayInColumn(month, "2026-06-18", -1)).toBeNull();
    expect(dayInColumn(month, "2026-07-09", 1)).toBeNull();
  });
});

describe("partsOfDay", () => {
  it("splits times by the salon's clock, leaving out empty parts", () => {
    const parts = partsOfDay(
      // 9:00, 11:45, 12:00 and 17:00 in Los Angeles.
      [
        "2026-06-17T16:00:00.000Z",
        "2026-06-17T18:45:00.000Z",
        "2026-06-17T19:00:00.000Z",
        "2026-06-18T00:00:00.000Z",
      ],
      "America/Los_Angeles"
    );
    expect(parts.map(({ name, times }) => [name, times.length])).toEqual([
      ["Morning", 2],
      ["Afternoon", 1],
      ["Evening", 1],
    ]);
    expect(partsOfDay(["2026-06-17T19:00:00.000Z"], "America/Los_Angeles")).toHaveLength(1);
  });
});
