import { describe, expect, it } from "vitest";

import {
  buildReport,
  chartBars,
  describeChange,
  REPORT_PERIODS,
  reportPeriod,
  summariseDay,
} from "@/features/analytics/reports";
import { addDays } from "@/lib/time";
import { appointment, service, staffMember } from "@/test/fixtures";
import type { AppointmentWithRelations } from "@/types";

const LA = "America/Los_Angeles";
const cut = service({ id: "cut", name: "Cut", price: 60 });
const color = service({ id: "color", name: "Color", price: 200 });
const mai = staffMember({ id: "mai", name: "Mai Tran" });
const jo = staffMember({ id: "jo", name: "Jo Park" });

const visit = (
  startsAt: string,
  details: Partial<AppointmentWithRelations> = {}
): AppointmentWithRelations =>
  appointment({
    startsAt,
    endsAt: new Date(Date.parse(startsAt) + 3_600_000).toISOString(),
    status: "completed",
    service: cut,
    staff: mai,
    price: 50,
    ...details,
  });

const nineToFive = (staffId: string) => ({
  staffId,
  hours: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startsMin: 540, endsMin: 1020 })),
  breaks: [],
  timeOff: [],
});

/** Monday 8 June to Sunday 14 June 2026. */
const build = (
  current: AppointmentWithRelations[],
  previous: AppointmentWithRelations[] = [],
  schedule = { hours: [], closures: [], team: [nineToFive("mai"), nineToFive("jo")] }
) =>
  buildReport({ current, previous, from: "2026-06-08", days: 7, timeZone: LA, team: [mai, jo], schedule });

describe("a report", () => {
  it("adds up what was charged, not what the service costs now", () => {
    const report = build([visit("2026-06-08T17:00:00Z", { price: 45.5 }), visit("2026-06-09T17:00:00Z")]);
    expect(report.totals.revenue).toBe(95.5);
    expect(report.totals.completed).toBe(2);
    expect(report.totals.averageTicket).toBe(47.75);
    expect(report.services).toEqual([{ id: "cut", name: "Cut", bookings: 2, revenue: 95.5 }]);
  });

  it("counts money only from visits that happened", () => {
    const { totals, services } = build([
      visit("2026-06-08T17:00:00Z"),
      visit("2026-06-08T18:00:00Z", { status: "confirmed" }),
      visit("2026-06-08T19:00:00Z", { status: "pending" }),
      visit("2026-06-08T20:00:00Z", { status: "cancelled" }),
      visit("2026-06-08T21:00:00Z", { status: "no-show" }),
    ]);
    expect(totals).toMatchObject({ revenue: 50, completed: 1, cancelled: 1, noShows: 1 });
    expect(totals.completionRate).toBeCloseTo(1 / 3);
    expect(services[0].bookings).toBe(1);
  });

  it("puts a late evening visit on the salon's date, not the server's", () => {
    // 8 PM on the 8th in Los Angeles is already the 9th in UTC.
    const { daily } = build([visit("2026-06-09T03:00:00Z")]);
    expect(daily).toHaveLength(7);
    expect(daily[0]).toEqual({ date: "2026-06-08", revenue: 50, appointments: 1 });
    expect(daily[1]).toEqual({ date: "2026-06-09", revenue: 0, appointments: 0 });
  });

  it("compares with the period before, unless there is nothing to compare with", () => {
    expect(build([visit("2026-06-08T17:00:00Z")]).previous).toBeNull();
    expect(
      build([visit("2026-06-08T17:00:00Z")], [visit("2026-06-01T17:00:00Z", { price: 40 })]).previous
    ).toMatchObject({ revenue: 40, completed: 1 });
  });

  it("has no average or completion rate until something has finished", () => {
    const { totals } = build([visit("2026-06-08T17:00:00Z", { status: "confirmed" })]);
    expect(totals.averageTicket).toBeNull();
    expect(totals.completionRate).toBeNull();
  });

  it("ranks services by what they brought in", () => {
    const { services } = build([
      visit("2026-06-08T17:00:00Z"),
      visit("2026-06-08T18:00:00Z"),
      visit("2026-06-08T19:00:00Z", { service: color, price: 200 }),
    ]);
    expect(services.map(({ name }) => name)).toEqual(["Color", "Cut"]);
  });

  it("shows how much of each person's working time was booked", () => {
    const { staff } = build([
      ...[8, 9, 10, 11].map((day) => visit(`2026-06-${String(day).padStart(2, "0")}T17:00:00Z`)),
      visit("2026-06-12T17:00:00Z", { status: "cancelled" }),
    ]);
    // Five 8-hour days, four hours of them booked.
    expect(staff[0]).toMatchObject({ bookings: 4, revenue: 200, bookedMin: 240, workingMin: 2400 });
    expect(staff[0].member.name).toBe("Mai Tran");
    expect(staff[1]).toMatchObject({ bookings: 0, revenue: 0, bookedMin: 0, workingMin: 2400 });
  });

  it("leaves out people who have left, unless they worked in the period", () => {
    const gone = staffMember({ id: "gone", name: "Gone Girl", isActive: false });
    const team = [mai, gone];
    const schedule = { hours: [], closures: [], team: [nineToFive("mai")] };
    const names = (current: AppointmentWithRelations[]) =>
      buildReport({ current, previous: [], from: "2026-06-08", days: 7, timeZone: LA, team, schedule })
        .staff.map(({ member }) => member.name);
    expect(names([])).toEqual(["Mai Tran"]);
    expect(names([visit("2026-06-08T17:00:00Z", { staff: gone })])).toEqual(["Gone Girl", "Mai Tran"]);
  });

  it("says how many visits were booked online", () => {
    const { totals } = build([
      visit("2026-06-08T17:00:00Z", { source: "online" }),
      visit("2026-06-08T18:00:00Z"),
      visit("2026-06-08T19:00:00Z", { source: "online", status: "cancelled" }),
    ]);
    expect(totals.online).toBe(1);
  });
});

describe("today at a glance", () => {
  const now = Date.parse("2026-06-08T20:30:00Z");

  it("separates money taken from money still booked", () => {
    expect(
      summariseDay(
        [
          visit("2026-06-08T17:00:00Z"),
          visit("2026-06-08T20:00:00Z", { status: "confirmed", price: 70 }),
          visit("2026-06-08T22:00:00Z", { status: "pending", price: 30 }),
          visit("2026-06-08T23:00:00Z", { status: "cancelled", price: 500 }),
          visit("2026-06-08T23:30:00Z", { status: "no-show", price: 500 }),
        ],
        now
      )
    ).toEqual({ revenue: 50, stillBooked: 100, appointments: 3, toCome: 1 });
  });
});

describe("the time a report covers", () => {
  it("ends today, and compares with the same stretch before it, up to the same time", () => {
    // Wednesday 17 June, 1 PM in Los Angeles.
    const period = reportPeriod(Date.parse("2026-06-17T20:00:00Z"), 7, LA);
    expect(period).toEqual({
      from: "2026-06-11",
      start: Date.parse("2026-06-11T07:00:00Z"),
      end: Date.parse("2026-06-18T07:00:00Z"),
      previousFrom: "2026-06-04",
      previousTo: "2026-06-10",
      previousStart: Date.parse("2026-06-04T07:00:00Z"),
      // The rest of that Wednesday would make this one look worse than it is.
      previousEnd: Date.parse("2026-06-10T20:00:00Z"),
    });
  });

  it("offers only whole weeks, so that weekdays compare fairly", () => {
    for (const days of REPORT_PERIODS) expect(days % 7).toBe(0);
  });
});

describe("the bars of the takings chart", () => {
  const days = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      date: addDays("2026-03-23", index),
      revenue: 10,
      appointments: 1,
    }));

  it("are days for a few weeks", () => {
    const bars = chartBars(days(28));
    expect(bars).toHaveLength(28);
    expect(bars[1]).toEqual({
      from: "2026-03-24",
      to: "2026-03-24",
      revenue: 10,
      appointments: 1,
    });
  });

  it("are weeks beyond that", () => {
    const bars = chartBars(days(91));
    expect(bars).toHaveLength(13);
    expect(bars[0]).toEqual({
      from: "2026-03-23",
      to: "2026-03-29",
      revenue: 70,
      appointments: 7,
    });
    expect(bars[12].to).toBe("2026-06-21");
  });
});

describe("describeChange", () => {
  const dollars = (value: number) => `${value} dollars`;

  it("says which way, how far and from what", () => {
    expect(describeChange(112, 100, dollars)).toBe("12% up from 100 dollars");
    expect(describeChange(50, 200, dollars)).toBe("75% down from 200 dollars");
  });

  it("doesn't make a percentage out of nothing, or next to nothing", () => {
    expect(describeChange(40, 0, dollars)).toBe("Up from 0 dollars");
    expect(describeChange(1000, 999, dollars)).toBe("Up from 999 dollars");
    expect(describeChange(0, 0, dollars)).toBe("Same as before");
  });

  it("has nothing to say without something to compare with", () => {
    expect(describeChange(40, null, dollars)).toBeUndefined();
    expect(describeChange(null, 40, dollars)).toBe("Was 40 dollars");
  });
});
