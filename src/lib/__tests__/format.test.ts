import { describe, expect, it } from "vitest";

import {
  formatClock,
  formatClockBrief,
  formatDate,
  formatDay,
  formatDays,
  formatDuration,
  formatMoney,
  formatTime,
  formatTimeRange,
  formatWait,
  sentence,
  telHref,
  zoneLabel,
} from "@/lib/format";

const LA = "America/Los_Angeles";
/** 9 PM on the 16th in Los Angeles, already the 17th in London. */
const LATE = "2026-06-17T04:00:00Z";

describe("times and dates", () => {
  it("shows the salon's clock, wherever the code runs", () => {
    expect(formatTime(LATE, LA)).toBe("9:00 PM");
    expect(formatTime(LATE, "Europe/London")).toBe("5:00 AM");
    expect(formatDate(LATE, LA)).toBe("Jun 16, 2026");
    expect(formatDate(LATE, "Europe/London")).toBe("Jun 17, 2026");
  });

  it("uses ordinary spaces, so the server and the browser agree", () => {
    expect(formatTime(LATE, LA)).not.toMatch(/\u202f|\u00a0/);
  });

  it("says AM or PM once when both ends share it", () => {
    expect(formatTimeRange("2026-06-16T21:00:00Z", "2026-06-16T21:45:00Z", LA)).toBe("2:00 – 2:45 PM");
    expect(formatTimeRange("2026-06-16T18:30:00Z", "2026-06-16T19:15:00Z", LA)).toBe("11:30 AM – 12:15 PM");
  });

  it("names a calendar date without shifting it", () => {
    expect(formatDay("2026-06-16")).toBe("Tue, Jun 16");
    expect(formatDay("2026-06-16", "long")).toBe("Tuesday, June 16");
    expect(formatDay("2026-01-01", "full")).toBe("Thursday, January 1, 2026");
  });

  it("writes opening hours from minutes after midnight", () => {
    expect(formatClock(540)).toBe("9:00 AM");
    expect(formatClock(0)).toBe("12:00 AM");
    expect(formatClock(1440)).toBe("midnight");
    expect(formatClock(1110)).toBe("6:30 PM");
  });

  it("leaves the minutes off a full hour where space is tight", () => {
    expect(formatClockBrief(600)).toBe("10 AM");
    expect(formatClockBrief(615)).toBe("10:15 AM");
    expect(formatClockBrief(1440)).toBe("midnight");
  });

  it("names a stretch of dates without repeating itself", () => {
    expect(formatDays("2026-06-15", "2026-06-21")).toBe("June 15 \u2013 21, 2026");
    expect(formatDays("2026-06-29", "2026-07-05")).toBe("June 29 \u2013 July 5, 2026");
    expect(formatDays("2026-12-28", "2027-01-03")).toBe("December 28, 2026 \u2013 January 3, 2027");
    expect(formatDays("2026-06-15", "2026-06-15")).toBe("June 15, 2026");
  });

  it("names a time zone the way people say it", () => {
    expect(zoneLabel(LA, Date.parse(LATE))).toBe("Pacific Time");
    expect(zoneLabel("UTC", Date.parse(LATE))).toMatch(/UTC|Coordinated Universal Time/);
  });
});

describe("money", () => {
  it("shows cents only when there are some", () => {
    expect(formatMoney(55)).toBe("$55");
    expect(formatMoney(45.5)).toBe("$45.50");
    expect(formatMoney(0)).toBe("$0");
    expect(formatMoney(1234.05)).toBe("$1,234.05");
  });

  it("isn't fooled by floating point", () => {
    expect(formatMoney(0.1 + 0.2)).toBe("$0.30");
    expect(formatMoney(29.999999999999996)).toBe("$30");
  });
});

describe("lengths of time", () => {
  it.each([
    [30, "30 min"],
    [60, "1 hr"],
    [90, "1 hr 30 min"],
    [120, "2 hr"],
  ])("writes a %i minute service as %s", (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });

  it.each([
    [30, "30 minutes"],
    [60, "1 hour"],
    [120, "2 hours"],
    [1440, "24 hours"],
    [2880, "2 days"],
    [90, "90 minutes"],
  ])("writes %i minutes of notice as %s", (minutes, text) => {
    expect(formatWait(minutes)).toBe(text);
  });
});

it("ends a sentence once, also after a name with a full stop of its own", () => {
  expect(sentence("Contact Harbor & Vine")).toBe("Contact Harbor & Vine.");
  expect(sentence("Contact Glow & Co.")).toBe("Contact Glow & Co.");
  expect(sentence("Contact Who's Next?")).toBe("Contact Who's Next?");
});

describe("telHref", () => {
  it("dials the number, whatever it is punctuated with, and its extension", () => {
    expect(telHref("(555) 010-2030")).toBe("tel:5550102030");
    expect(telHref("+44 20 7946 0958")).toBe("tel:+442079460958");
    expect(telHref("555.010.2030 x12")).toBe("tel:5550102030;ext=12");
  });
});
