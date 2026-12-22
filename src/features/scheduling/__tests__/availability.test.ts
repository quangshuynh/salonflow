import { describe, expect, it } from "vitest";

import {
  findAvailability,
  staffTimeProblems,
  workingTime,
} from "@/features/scheduling/availability";
import type { AvailabilityQuery, StaffSchedule } from "@/features/scheduling/types";
import { toZoned } from "@/lib/time";

const LA = "America/Los_Angeles";
/** Monday. Far enough ahead of NOW that notice never interferes. */
const MONDAY = "2026-06-15";
const NOW = Date.parse("2026-06-10T16:00:00Z");

function at(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function window(weekday: number, starts: string, ends: string) {
  return { weekday, startsMin: at(starts), endsMin: at(ends) };
}

function busy(starts: string, ends: string) {
  return { startsAt: Date.parse(starts), endsAt: Date.parse(ends) };
}

function person(overrides: Partial<StaffSchedule> = {}): StaffSchedule {
  return {
    staffId: "ana",
    hours: [window(1, "09:00", "12:00")],
    breaks: [],
    busy: [],
    ...overrides,
  };
}

function query(overrides: Partial<AvailabilityQuery> = {}): AvailabilityQuery {
  return {
    timeZone: LA,
    service: { durationMin: 60, bufferBeforeMin: 0, bufferAfterMin: 0 },
    rules: { intervalMin: 30, minNoticeMin: 0, maxAdvanceDays: 365 },
    closures: [],
    staff: [person()],
    from: MONDAY,
    days: 1,
    now: NOW,
    ...overrides,
  };
}

/** Start times of the first day, as the salon's wall clock shows them. */
function times(q: AvailabilityQuery): string[] {
  return findAvailability(q)[0].slots.map(({ startsAt }) => {
    const { minutes } = toZoned(startsAt, q.timeZone);
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  });
}

describe("findAvailability: working hours", () => {
  it("offers times on the salon's grid whose whole duration fits", () => {
    expect(times(query())).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  it("starts the grid at the hour, not at an odd opening time", () => {
    const staff = [person({ hours: [window(1, "09:10", "11:00")] })];
    expect(times(query({ staff }))).toEqual(["09:30", "10:00"]);
  });

  it("does not run an appointment across a split day", () => {
    const staff = [
      person({ hours: [window(1, "09:00", "10:30"), window(1, "13:00", "14:00")] }),
    ];
    expect(times(query({ staff }))).toEqual(["09:00", "09:30", "13:00"]);
  });

  it("leaves breaks free, including appointments that would run into one", () => {
    const staff = [person({ breaks: [window(1, "10:30", "11:00")] })];
    expect(times(query({ staff }))).toEqual(["09:00", "09:30", "11:00"]);
  });

  it("can offer an appointment that ends at midnight", () => {
    const staff = [person({ hours: [window(1, "22:30", "24:00")] })];
    expect(times(query({ staff }))).toEqual(["22:30", "23:00"]);
  });
});

describe("findAvailability: what is already booked", () => {
  it("removes times that touch an existing appointment, but not neighbours", () => {
    // 10:00–10:30 in Los Angeles.
    const staff = [person({ busy: [busy("2026-06-15T17:00Z", "2026-06-15T17:30Z")] })];
    expect(times(query({ staff }))).toEqual(["09:00", "10:30", "11:00"]);
  });

  it("keeps the service's own buffers clear of other appointments", () => {
    const staff = [person({ busy: [busy("2026-06-15T17:00Z", "2026-06-15T17:30Z")] })];
    const service = { durationMin: 30, bufferBeforeMin: 15, bufferAfterMin: 15 };
    // 09:30 would need the chair until 10:15; 10:30 would need it from 10:15.
    expect(times(query({ staff, service }))).toEqual(["09:00", "11:00", "11:30"]);
  });

  it("lets a buffer run past closing time and into a break", () => {
    const staff = [
      person({ hours: [window(1, "09:00", "11:00")], breaks: [window(1, "10:00", "10:30")] }),
    ];
    const service = { durationMin: 30, bufferBeforeMin: 0, bufferAfterMin: 20 };
    expect(times(query({ staff, service }))).toEqual(["09:00", "09:30", "10:30"]);
  });
});

describe("findAvailability: booking rules", () => {
  it("hides times inside the notice period", () => {
    // 10:05 in Los Angeles; with an hour's notice the next start is 11:30.
    const now = Date.parse("2026-06-15T17:05:00Z");
    const rules = { intervalMin: 30, minNoticeMin: 60, maxAdvanceDays: 365 };
    const staff = [person({ hours: [window(1, "09:00", "14:00")] })];
    expect(times(query({ now, rules, staff }))).toEqual(["11:30", "12:00", "12:30", "13:00"]);
  });

  it("allows a time exactly at the end of the notice period", () => {
    const now = Date.parse("2026-06-15T17:00:00Z");
    const rules = { intervalMin: 30, minNoticeMin: 60, maxAdvanceDays: 365 };
    expect(times(query({ now, rules }))).toEqual(["11:00"]);
  });

  it("counts the advance limit in the salon's calendar days", () => {
    // 23:00 on Sunday in Los Angeles, already Monday in UTC.
    const now = Date.parse("2026-06-15T06:00:00Z");
    const rules = { intervalMin: 30, minNoticeMin: 0, maxAdvanceDays: 1 };
    const staff = [person({ hours: [window(1, "09:00", "10:00"), window(2, "09:00", "10:00")] })];
    const days = findAvailability(query({ now, rules, staff, from: "2026-06-14", days: 3 }));
    expect(days.map(({ date, status }) => [date, status])).toEqual([
      ["2026-06-14", "closed"],
      ["2026-06-15", "open"],
      ["2026-06-16", "out-of-range"],
    ]);
  });
});

describe("findAvailability: whole days", () => {
  it("tells a closed day from one that is fully booked", () => {
    const staff = [
      person({
        hours: [window(1, "09:00", "10:00"), window(2, "09:00", "10:00")],
        busy: [busy("2026-06-15T16:00Z", "2026-06-15T17:00Z")],
      }),
    ];
    const days = findAvailability(query({ staff, days: 3 }));
    expect(days.map(({ status }) => status)).toEqual(["full", "open", "closed"]);
  });

  it("offers nothing on a closure, whoever is scheduled", () => {
    const closures = [{ startsOn: "2026-06-14", endsOn: "2026-06-15", reason: "Holiday" }];
    const [day] = findAvailability(query({ closures }));
    expect(day).toMatchObject({ status: "closed", slots: [], reason: "Holiday" });
  });
});

describe("findAvailability: several people", () => {
  it("offers a time if anyone is free, and says who", () => {
    const staff = [
      person({ staffId: "ana", busy: [busy("2026-06-15T16:00Z", "2026-06-15T18:00Z")] }),
      person({ staffId: "ben", hours: [window(1, "09:00", "11:30")] }),
    ];
    const [day] = findAvailability(query({ staff }));
    expect(day.slots.map(({ staffIds }) => staffIds)).toEqual([
      ["ben"], // 09:00
      ["ben"], // 09:30
      ["ben"], // 10:00
      ["ben"], // 10:30
      ["ana"], // 11:00, past Ben's day but after Ana's appointment
    ]);
  });
});

describe("findAvailability: clock changes", () => {
  const allDay = [person({ hours: [window(0, "00:00", "24:00")] })];

  it("keeps opening hours on the wall clock when the offset changes", () => {
    const staff = [person({ hours: [window(0, "09:00", "10:00")] })];
    const starts = (from: string) =>
      new Date(
        findAvailability(query({ staff, from, now: Date.parse("2026-01-01T00:00Z") }))[0].slots[0].startsAt
      ).toISOString();
    // The Sundays either side of the change, both 9 AM on the wall.
    expect(starts("2026-03-01")).toBe("2026-03-01T17:00:00.000Z");
    expect(starts("2026-03-08")).toBe("2026-03-08T16:00:00.000Z");
  });

  it("never offers a time the clocks skip", () => {
    const offered = times(
      query({ staff: allDay, from: "2026-03-08", now: Date.parse("2026-03-01T00:00Z") })
    );
    expect(offered).toContain("01:30");
    expect(offered).not.toContain("02:00");
    expect(offered).not.toContain("02:30");
    expect(offered).toContain("03:00");
    // 23 real hours, minus the last start that no longer fits.
    expect(offered).toHaveLength(45);
  });

  it("offers a repeated time once", () => {
    const offered = times(
      query({ staff: allDay, from: "2026-11-01", now: Date.parse("2026-10-20T00:00Z") })
    );
    expect(offered.filter((time) => time === "01:30")).toHaveLength(1);
  });

  it("measures an appointment in real time across the change", () => {
    // Open midnight to 3 AM: two real hours that night, so a two-hour
    // service fits only at the very start.
    const staff = [person({ hours: [window(0, "00:00", "03:00")] })];
    const service = { durationMin: 120, bufferBeforeMin: 0, bufferAfterMin: 0 };
    const q = query({ staff, service, from: "2026-03-08", now: Date.parse("2026-03-01T00:00Z") });
    expect(times(q)).toEqual(["00:00"]);
  });
});

describe("staffTimeProblems", () => {
  const base = {
    timeZone: LA,
    closures: [],
    service: { durationMin: 60, bufferBeforeMin: 0, bufferAfterMin: 0 },
  };
  const nine = Date.parse("2026-06-15T16:00:00Z");

  it("finds nothing when the person is free", () => {
    expect(staffTimeProblems({ ...base, staff: person(), startsAt: nine })).toEqual([]);
  });

  it("accepts a time off the public grid, which only the salon can use", () => {
    expect(
      staffTimeProblems({ ...base, staff: person(), startsAt: nine + 7 * 60_000 })
    ).toEqual([]);
  });

  it.each([
    ["closed", { closures: [{ startsOn: MONDAY, endsOn: MONDAY, reason: null }] }, person()],
    ["outside-hours", {}, person({ hours: [window(1, "13:00", "17:00")] })],
    ["break", {}, person({ breaks: [window(1, "09:30", "09:45")] })],
    ["time-off", {}, person({ timeOff: [busy("2026-06-15T15:00Z", "2026-06-16T01:00Z")] })],
    ["busy", {}, person({ busy: [busy("2026-06-15T16:30Z", "2026-06-15T17:30Z")] })],
  ])("names the problem: %s", (problem, overrides, staff) => {
    expect(staffTimeProblems({ ...base, ...overrides, staff, startsAt: nine })).toEqual([
      problem,
    ]);
  });

  it("names every problem at once, so nobody is asked twice", () => {
    expect(
      staffTimeProblems({
        ...base,
        startsAt: nine,
        staff: person({
          breaks: [window(1, "09:30", "09:45")],
          busy: [busy("2026-06-15T16:30Z", "2026-06-15T17:30Z")],
        }),
      })
    ).toEqual(["break", "busy"]);
  });

  it("still notices another appointment on a day the salon is closed", () => {
    expect(
      staffTimeProblems({
        ...base,
        startsAt: nine,
        closures: [{ startsOn: MONDAY, endsOn: MONDAY, reason: null }],
        staff: person({ busy: [busy("2026-06-15T16:30Z", "2026-06-15T17:30Z")] }),
      })
    ).toEqual(["closed", "busy"]);
  });
});

describe("workingTime", () => {
  const on = (
    date: string,
    staff: Partial<StaffSchedule> = {},
    closures: AvailabilityQuery["closures"] = []
  ) =>
    workingTime({ staff: person(staff), closures, date, timeZone: LA }).map(
      ({ startsAt, endsAt }) =>
        [startsAt, endsAt].map((instant) => toZoned(instant, LA).minutes / 60)
    );

  it("is the day's hours with breaks and leave taken out", () => {
    const hours = [window(1, "09:00", "17:00")];
    expect(on(MONDAY, { hours })).toEqual([[9, 17]]);
    expect(on(MONDAY, { hours, breaks: [window(1, "12:00", "13:00")] })).toEqual([
      [9, 12],
      [13, 17],
    ]);
    // Leave from 3 PM, running on past the end of the day.
    expect(
      on(MONDAY, {
        hours,
        breaks: [window(1, "12:00", "13:00")],
        timeOff: [busy("2026-06-15T22:00Z", "2026-06-17T00:00Z")],
      })
    ).toEqual([
      [9, 12],
      [13, 15],
    ]);
  });

  it("is nothing on a day off, on leave, or when the salon is closed", () => {
    const hours = [window(1, "09:00", "17:00")];
    expect(on("2026-06-16", { hours })).toEqual([]);
    expect(
      on(MONDAY, { hours, timeOff: [busy("2026-06-15T07:00Z", "2026-06-16T07:00Z")] })
    ).toEqual([]);
    expect(
      on(MONDAY, { hours }, [{ startsOn: "2026-06-14", endsOn: "2026-06-16", reason: null }])
    ).toEqual([]);
  });

  it("counts real hours when the clocks change during a shift", () => {
    // Sunday 8 March 2026: 2 AM becomes 3 AM, so midnight to 6 AM is 5 hours.
    const [shift] = workingTime({
      staff: person({ hours: [window(0, "00:00", "06:00")] }),
      closures: [],
      date: "2026-03-08",
      timeZone: LA,
    });
    expect((shift.endsAt - shift.startsAt) / 3_600_000).toBe(5);
  });
});
