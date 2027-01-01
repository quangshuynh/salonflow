import { describe, expect, it } from "vitest";

import {
  groupByDay,
  offHours,
  placeOnDay,
  splitVisits,
  visibleHours,
} from "@/features/appointments/helpers";
import { appointment } from "@/test/fixtures";
import type { AppointmentStatus } from "@/types";

const LA = "America/Los_Angeles";

/** An appointment on June 16 in Los Angeles, from and to minutes past midnight. */
function at(id: string, from: number, to: number, status: AppointmentStatus = "confirmed") {
  const midnight = Date.parse("2026-06-16T07:00:00Z");
  return appointment({
    id,
    status,
    startsAt: new Date(midnight + from * 60_000).toISOString(),
    endsAt: new Date(midnight + to * 60_000).toISOString(),
  });
}

describe("groupByDay", () => {
  it("uses the salon's calendar, not the reader's or UTC's", () => {
    // 9 PM on the 16th in Los Angeles is already the 17th in UTC.
    const evening = appointment({ id: "evening", startsAt: "2026-06-17T04:00:00.000Z" });
    const morning = appointment({ id: "morning", startsAt: "2026-06-17T16:00:00.000Z" });
    const days = groupByDay([evening, morning], LA);
    expect(days.map(({ date, appointments }) => [date, appointments.map(({ id }) => id)])).toEqual([
      ["2026-06-16", ["evening"]],
      ["2026-06-17", ["morning"]],
    ]);
  });

  it("goes backwards through the past, though the latest two began together", () => {
    const days = groupByDay(
      [at("last", 900, 960), at("also last", 900, 930), at("first", 540, 600), at("before", -60, 0)],
      LA,
      "latest first"
    );
    expect(days.map(({ date, appointments }) => [date, appointments.map(({ id }) => id)])).toEqual([
      ["2026-06-16", ["last", "also last", "first"]],
      ["2026-06-15", ["before"]],
    ]);
  });
});

describe("splitVisits", () => {
  it("keeps what is over or off out of what is coming up, whatever its time", () => {
    const visits = [
      at("asked for", 960, 1020, "pending"),
      at("done early", 930, 990, "completed"),
      at("called off", 1020, 1080, "cancelled"),
      at("this morning", 540, 600),
      at("yesterday", -600, -540),
    ];
    const { upcoming, past } = splitVisits(visits, Date.parse("2026-06-16T07:00:00Z"));
    // The next one first, and the latest first of those behind them.
    expect(upcoming.map(({ id }) => id)).toEqual(["this morning", "asked for"]);
    expect(past.map(({ id }) => id)).toEqual(["called off", "done early", "yesterday"]);
  });
});

describe("placeOnDay", () => {
  const lanes = (list: ReturnType<typeof at>[]) =>
    placeOnDay(list, "2026-06-16", LA).map(({ appointment: { id }, lane, lanes: of }) => [
      id,
      lane,
      of,
    ]);

  it("measures from midnight on the salon's clock", () => {
    const [placed] = placeOnDay([at("a", 600, 645)], "2026-06-16", LA);
    expect(placed).toMatchObject({ startsMin: 600, endsMin: 645 });
  });

  it("gives the full width to appointments that only touch", () => {
    expect(lanes([at("a", 600, 660), at("b", 660, 720)])).toEqual([
      ["a", 0, 1],
      ["b", 0, 1],
    ]);
  });

  it("puts overlapping ones side by side", () => {
    expect(lanes([at("a", 600, 660), at("b", 630, 690)])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
    ]);
  });

  it("reuses a lane once it is free, within the same clash", () => {
    // a runs past both b and c, which don't meet each other.
    expect(lanes([at("a", 600, 720), at("b", 610, 640), at("c", 650, 700)])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
      ["c", 1, 2],
    ]);
  });

  it("doesn't let a clash in the morning squeeze the afternoon", () => {
    expect(lanes([at("a", 600, 660), at("b", 630, 690), at("c", 900, 960)])[2]).toEqual([
      "c",
      0,
      1,
    ]);
  });

  it("cuts off what runs past midnight", () => {
    const [placed] = placeOnDay([at("late", 1400, 1500)], "2026-06-16", LA);
    expect(placed.endsMin).toBe(1440);
    const [rest] = placeOnDay([at("late", 1400, 1500)], "2026-06-17", LA);
    expect(rest).toMatchObject({ startsMin: 0, endsMin: 60 });
  });
});

describe("visibleHours", () => {
  it("covers opening hours and anything booked outside them", () => {
    expect(visibleHours([{ startsMin: 570, endsMin: 1080 }], [])).toEqual({ from: 9, to: 18 });
    expect(
      visibleHours([{ startsMin: 570, endsMin: 1080 }], [{ startsMin: 440, endsMin: 1100 }])
    ).toEqual({ from: 7, to: 19 });
  });

  it("shows an ordinary day when the salon is closed", () => {
    expect(visibleHours([], [])).toEqual({ from: 9, to: 18 });
  });
});

describe("offHours", () => {
  it("is everything somebody isn't working", () => {
    const work = [
      { startsMin: 600, endsMin: 780 },
      { startsMin: 810, endsMin: 1080 },
    ];
    expect(offHours(work, 540, 1140)).toEqual([
      { startsMin: 540, endsMin: 600 },
      { startsMin: 780, endsMin: 810 },
      { startsMin: 1080, endsMin: 1140 },
    ]);
  });

  it("is the whole day on a day off", () => {
    expect(offHours([], 540, 1080)).toEqual([{ startsMin: 540, endsMin: 1080 }]);
  });
});
