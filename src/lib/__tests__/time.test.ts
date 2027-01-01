import { describe, expect, it } from "vitest";

import {
  addDays,
  clockToMinutes,
  daysBetween,
  isValidTimeZone,
  minutesToClock,
  timeZones,
  todayIn,
  toZoned,
  weekdayOf,
  zonedToInstant,
} from "@/lib/time";

const LA = "America/Los_Angeles";

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

/** "HH:MM" as minutes after midnight, to keep the cases readable. */
function at(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

describe("zonedToInstant", () => {
  it("applies the offset in force on that date", () => {
    expect(iso(zonedToInstant("2026-01-15", at("09:00"), LA))).toBe("2026-01-15T17:00:00.000Z");
    expect(iso(zonedToInstant("2026-07-15", at("09:00"), LA))).toBe("2026-07-15T16:00:00.000Z");
  });

  it("handles offsets that are not whole hours", () => {
    expect(iso(zonedToInstant("2026-03-01", at("10:00"), "Asia/Kathmandu"))).toBe(
      "2026-03-01T04:15:00.000Z"
    );
  });

  it("accepts midnight at the end of the day", () => {
    expect(zonedToInstant("2026-01-15", 1440, LA)).toBe(zonedToInstant("2026-01-16", 0, LA));
  });

  /**
   * What PostgreSQL 17 answers for the same input, copied from a real server.
   * The database re-validates every booking with its own conversion, so the
   * two have to agree exactly: a skipped local time takes the offset from
   * before the change, a repeated one means its second occurrence.
   */
  it.each([
    ["skipped", "2026-03-08", "02:00", LA, "2026-03-08T10:00:00.000Z"],
    ["skipped", "2026-03-08", "02:30", LA, "2026-03-08T10:30:00.000Z"],
    ["repeated", "2026-11-01", "01:00", LA, "2026-11-01T09:00:00.000Z"],
    ["repeated", "2026-11-01", "01:30", LA, "2026-11-01T09:30:00.000Z"],
    ["after the change", "2026-11-01", "02:00", LA, "2026-11-01T10:00:00.000Z"],
    ["skipped", "2026-03-29", "01:30", "Europe/London", "2026-03-29T01:30:00.000Z"],
    ["repeated", "2026-10-25", "01:30", "Europe/London", "2026-10-25T01:30:00.000Z"],
    ["repeated", "2026-10-25", "01:30", "Europe/Dublin", "2026-10-25T01:30:00.000Z"],
    ["skipped", "2026-10-04", "02:30", "Australia/Sydney", "2026-10-03T16:30:00.000Z"],
    ["repeated", "2026-04-05", "02:30", "Australia/Sydney", "2026-04-04T16:30:00.000Z"],
    ["half-hour skip", "2026-10-04", "02:15", "Australia/Lord_Howe", "2026-10-03T15:45:00.000Z"],
    ["half-hour repeat", "2026-04-05", "01:45", "Australia/Lord_Howe", "2026-04-04T15:15:00.000Z"],
    ["skipped midnight", "2026-09-06", "00:30", "America/Santiago", "2026-09-06T04:30:00.000Z"],
    ["repeated before midnight", "2026-04-04", "23:30", "America/Santiago", "2026-04-05T03:30:00.000Z"],
  ])("matches PostgreSQL for a %s time: %s %s %s", (_case, date, time, zone, expected) => {
    expect(iso(zonedToInstant(date, at(time), zone))).toBe(expected);
  });

  it("leaves the hour before a repeated hour alone", () => {
    expect(iso(zonedToInstant("2026-11-01", at("00:30"), LA))).toBe("2026-11-01T07:30:00.000Z");
  });
});

describe("toZoned", () => {
  it("reads the salon's calendar date, not the UTC one", () => {
    expect(toZoned(Date.parse("2026-01-16T02:30:00Z"), LA)).toEqual({
      date: "2026-01-15",
      minutes: at("18:30"),
    });
  });

  it("reports midnight as the start of a day", () => {
    expect(toZoned(Date.parse("2026-01-15T08:00:00Z"), LA)).toEqual({
      date: "2026-01-15",
      minutes: 0,
    });
  });

  it("round-trips every quarter hour that exists, across clock changes", () => {
    const zones = [LA, "Europe/London", "Australia/Lord_Howe", "America/Santiago", "Asia/Kathmandu"];
    const dates = ["2026-03-08", "2026-03-29", "2026-04-05", "2026-09-06", "2026-10-04", "2026-11-01"];
    let skipped = 0;

    for (const zone of zones) {
      for (const date of dates) {
        for (let minutes = 0; minutes < 1440; minutes += 15) {
          const back = toZoned(zonedToInstant(date, minutes, zone), zone);
          if (back.date === date && back.minutes === minutes) continue;
          skipped += 1;
          // A time that doesn't exist lands on the far side of the gap.
          expect(back.date).toBe(date);
          expect(back.minutes).toBeGreaterThan(minutes);
        }
      }
    }

    // LA and London skip 4 quarter hours, Santiago 4, Lord Howe 2.
    expect(skipped).toBe(14);
  });
});

describe("calendar dates", () => {
  it("adds days across month, year, and leap-day boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("does not lose a day when the clocks change", () => {
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09");
    expect(daysBetween("2026-10-31", "2026-11-02")).toBe(2);
  });

  it("numbers weekdays from Sunday, as the database does", () => {
    expect(weekdayOf("2026-12-20")).toBe(0);
    expect(weekdayOf("2026-12-26")).toBe(6);
  });

  it("knows what day it is where the salon is", () => {
    const now = Date.parse("2026-12-31T20:00:00Z");
    expect(todayIn(LA, now)).toBe("2026-12-31");
    expect(todayIn("Asia/Tokyo", now)).toBe("2027-01-01");
  });
});

describe("isValidTimeZone", () => {
  it("accepts IANA names and refuses everything else", () => {
    expect(isValidTimeZone("America/Los_Angeles")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isValidTimeZone("+05:00")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
});

describe("clock values", () => {
  it("reads and writes what a time input holds", () => {
    expect(clockToMinutes("00:00")).toBe(0);
    expect(clockToMinutes("14:05")).toBe(845);
    expect(minutesToClock(845)).toBe("14:05");
    expect(minutesToClock(0)).toBe("00:00");
  });
});

describe("timeZones", () => {
  it("lists names that are all usable, and none that are bare offsets", () => {
    const zones = timeZones();
    expect(zones).toContain("America/Chicago");
    expect(zones).toContain("Europe/London");
    expect(zones.length).toBeGreaterThan(300);
    expect(zones.filter((zone) => !isValidTimeZone(zone))).toEqual([]);
    expect(zones.filter((zone) => zone.startsWith("Etc/"))).toEqual([]);
  });
});
