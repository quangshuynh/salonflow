import { describe, expect, it } from "vitest";

import { openingToday, weeklyHours } from "@/features/booking/opening";

const LA = "America/Los_Angeles";
const HOURS = [
  { weekday: 1, startsMin: 540, endsMin: 720 },
  { weekday: 1, startsMin: 780, endsMin: 1080 },
  { weekday: 2, startsMin: 600, endsMin: 1080 },
  { weekday: 6, startsMin: 600, endsMin: 960 },
];
/** Monday 15 June 2026. */
const at = (time: string) => Date.parse(`2026-06-15T${time}:00-07:00`);
const today = (now: number, closures: Parameters<typeof openingToday>[0]["closures"] = []) =>
  openingToday({ hours: HOURS, closures, timeZone: LA, now });

describe("whether the salon is open", () => {
  it.each([
    ["before opening", at("08:00"), "Opens today at 9:00 AM"],
    ["in the morning", at("10:00"), "Open until 12:00 PM"],
    ["over lunch", at("12:30"), "Opens today at 1:00 PM"],
    ["in the afternoon", at("17:59"), "Open until 6:00 PM"],
    ["once it closes", at("18:00"), "Closed, opens tomorrow at 10:00 AM"],
  ])("says so %s", (_, now, text) => {
    expect(today(now).text).toBe(text);
  });

  it("names the next opening day when it isn't tomorrow", () => {
    expect(today(at("18:00") + 86_400_000).text).toBe("Closed, opens Saturday at 10:00 AM");
  });

  it("knows about holidays, today's and the next few days'", () => {
    const closed = { startsOn: "2026-06-15", endsOn: "2026-06-16", reason: "Staff training" };
    expect(today(at("10:00"), [closed])).toEqual({
      open: false,
      text: "Closed today, Staff training",
    });
    expect(
      today(at("19:00"), [{ ...closed, startsOn: "2026-06-16" }]).text
    ).toBe("Closed, opens Saturday at 10:00 AM");
  });

  it("does not invent hours for a salon that hasn't set any", () => {
    expect(openingToday({ hours: [], closures: [], timeZone: LA, now: at("10:00") })).toEqual({
      open: false,
      text: "Hours by appointment",
    });
  });
});

describe("the week's hours", () => {
  it("lists every day from Monday, split shifts together, closed days included", () => {
    const week = weeklyHours(HOURS);
    expect(week.map(({ weekday }) => weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(week[0]).toEqual({
      weekday: 1,
      name: "Monday",
      hours: ["9:00 AM – 12:00 PM", "1:00 – 6:00 PM"],
    });
    expect(week[2].hours).toEqual([]);
  });
});
