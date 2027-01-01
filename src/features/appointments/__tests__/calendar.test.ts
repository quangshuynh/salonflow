import { describe, expect, it } from "vitest";

import { describeDay } from "@/components/calendar/describe-day";
import { calendarRange, dayColumns } from "@/features/appointments/calendar";
import type { SalonSchedule } from "@/features/scheduling/types";
import { appointment, staffMember } from "@/test/fixtures";

const LA = "America/Los_Angeles";
/** A Tuesday. */
const DAY = "2026-06-16";
/** An hour from 10 AM that day. */
const AT_TEN = { startsAt: "2026-06-16T17:00:00.000Z", endsAt: "2026-06-16T18:00:00.000Z" };

const mai = staffMember({ id: "mai", name: "Mai Tran" });
const jordan = staffMember({ id: "jordan", name: "Jordan Kim" });
const left = staffMember({ id: "left", name: "Lou Ex", isActive: false });

const everyDay = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  startsMin: 540,
  endsMin: 1080,
}));
const schedule: SalonSchedule = {
  hours: everyDay,
  closures: [],
  team: [
    { staffId: "mai", hours: everyDay, breaks: [{ weekday: 2, startsMin: 720, endsMin: 750 }], timeOff: [] },
    {
      staffId: "jordan",
      hours: everyDay,
      breaks: [],
      timeOff: [
        {
          id: "x",
          startsAt: "2026-06-16T21:00:00.000Z",
          endsAt: "2026-06-18T07:00:00.000Z",
          reason: "Dentist",
        },
      ],
    },
    { staffId: "left", hours: everyDay, breaks: [], timeOff: [] },
  ],
};

const columns = (options: Partial<Parameters<typeof dayColumns>[0]> = {}) =>
  dayColumns({
    date: DAY,
    timeZone: LA,
    team: [mai, jordan, left],
    schedule,
    appointments: [],
    ...options,
  });

describe("dayColumns", () => {
  it("has a column for everyone who works here", () => {
    expect(columns().columns.map(({ member }) => member.id)).toEqual(["mai", "jordan"]);
  });

  it("keeps somebody who has left while they still have appointments that day", () => {
    const { columns: found } = columns({
      appointments: [appointment({ staff: left, ...AT_TEN })],
    });
    expect(found.map(({ member }) => member.id)).toEqual(["mai", "jordan", "left"]);
    // Whatever hours they used to have.
    expect(found[2]).toMatchObject({ off: [{ startsMin: 0, endsMin: 1440 }], workingMin: 0 });
    expect(describeDay(found[2], false)).toBe("No longer works here");
    expect(describeDay(found[1], false)).toBe("5 hr free");
  });

  it("marks what isn't working time and says why", () => {
    const [first, second] = columns().columns;
    expect(first.away).toEqual([{ startsMin: 720, endsMin: 750, label: "Break" }]);
    expect(second.away).toEqual([{ startsMin: 840, endsMin: 1440, label: "Off (Dentist)" }]);
    expect(first.off).toEqual([
      { startsMin: 0, endsMin: 540 },
      { startsMin: 1080, endsMin: 1440 },
    ]);
  });

  it("shows opening hours, and further when something is booked outside them", () => {
    expect(columns().hours).toEqual({ from: 9, to: 18 });
    const early = appointment({
      staff: mai,
      startsAt: "2026-06-16T14:30:00.000Z",
      endsAt: "2026-06-16T15:00:00.000Z",
    });
    expect(columns({ appointments: [early] }).hours).toEqual({ from: 7, to: 18 });
  });

  it("takes in somebody who starts before the salon opens", () => {
    const early = everyDay.map((day) => ({ ...day, startsMin: 480 }));
    const { hours } = columns({
      schedule: { ...schedule, team: [{ ...schedule.team[0], hours: early }] },
    });
    expect(hours.from).toBe(8);
  });

  it("says the salon is closed, and leaves the whole day off", () => {
    const { closed, columns: found } = columns({
      schedule: {
        ...schedule,
        closures: [{ id: "c", startsOn: DAY, endsOn: DAY, reason: "Juneteenth" }],
      },
    });
    expect(closed).toEqual({ reason: "Juneteenth" });
    expect(found[0].off).toEqual([{ startsMin: 0, endsMin: 1440 }]);
    expect(found[0].away).toEqual([]);
  });

  it("leaves cancelled appointments out of the way of what replaced them", () => {
    const cancelled = appointment({ id: "a", staff: mai, status: "cancelled", ...AT_TEN });
    const replacement = appointment({ id: "b", staff: mai, ...AT_TEN });
    const [column] = columns({ appointments: [cancelled, replacement] }).columns;
    expect(column.placed.map(({ appointment: { id }, lanes }) => [id, lanes])).toEqual([["b", 1]]);
    expect(column.cancelled).toBe(1);
  });

  it("adds up how much of the day is booked", () => {
    const [column] = columns({
      appointments: [
        appointment({ staff: mai, ...AT_TEN }),
        // Nobody came, so nobody was busy.
        appointment({
          staff: mai,
          status: "no-show",
          startsAt: "2026-06-16T20:00:00.000Z",
          endsAt: "2026-06-16T21:00:00.000Z",
        }),
      ],
    }).columns;
    // Nine hours less half an hour's break.
    expect(column).toMatchObject({ bookedMin: 60, workingMin: 510 });
  });

  it("takes from somebody's free time only what is in it, and that once", () => {
    const [column] = columns({
      appointments: [
        appointment({ staff: mai, ...AT_TEN }),
        // Over the first one, on purpose.
        appointment({ staff: mai, ...AT_TEN }),
        // From 5:30 PM to 6:30 PM, half an hour past closing.
        appointment({
          staff: mai,
          startsAt: "2026-06-17T00:30:00.000Z",
          endsAt: "2026-06-17T01:30:00.000Z",
        }),
      ],
    }).columns;
    expect(column.bookedMin).toBe(90);
    expect(describeDay(column, false)).toBe("7 hr free");
  });
});

describe("calendarRange", () => {
  it("is the day, or the Monday to Sunday around it", () => {
    expect(calendarRange("2026-06-16", "day")).toEqual({ from: "2026-06-16", days: 1 });
    expect(calendarRange("2026-06-16", "week")).toEqual({ from: "2026-06-15", days: 7 });
    expect(calendarRange("2026-06-21", "week")).toEqual({ from: "2026-06-15", days: 7 });
    expect(calendarRange("2026-06-22", "week")).toEqual({ from: "2026-06-22", days: 7 });
  });
});
