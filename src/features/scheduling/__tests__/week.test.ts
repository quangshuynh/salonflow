import { describe, expect, it } from "vitest";

import { checkWeek, copyDay, toRows, type WeekRow } from "@/features/scheduling/week";

const row = (weekday: number, start: string, end: string): WeekRow => ({ weekday, start, end });

describe("the week editor's rows", () => {
  it("survive the trip there and back", () => {
    const windows = [
      { weekday: 1, startsMin: 540, endsMin: 720 },
      { weekday: 1, startsMin: 780, endsMin: 1080 },
      { weekday: 6, startsMin: 600, endsMin: 1440 },
    ];
    const rows = toRows(windows);
    expect(rows).toEqual([row(1, "09:00", "12:00"), row(1, "13:00", "18:00"), row(6, "10:00", "00:00")]);
    expect(checkWeek(rows)).toEqual({ windows, errors: {} });
  });

  it("read midnight as the end of the day, not its start", () => {
    expect(checkWeek([row(5, "18:00", "00:00")]).windows).toEqual([
      { weekday: 5, startsMin: 1080, endsMin: 1440 },
    ]);
  });

  it("come out in order however they were added", () => {
    const { windows } = checkWeek([row(2, "13:00", "17:00"), row(1, "09:00", "12:00"), row(2, "09:00", "12:00")]);
    expect(windows?.map(({ weekday, startsMin }) => [weekday, startsMin])).toEqual([
      [1, 540],
      [2, 540],
      [2, 780],
    ]);
  });

  it("become one stretch where they meet", () => {
    const { windows, errors } = checkWeek([row(1, "12:00", "18:00"), row(1, "09:00", "12:00")]);
    expect(windows).toEqual([{ weekday: 1, startsMin: 540, endsMin: 1080 }]);
    expect(errors).toEqual({});
  });

  it("say which row is wrong, and why", () => {
    const { windows, errors } = checkWeek([
      row(1, "09:00", "12:00"),
      row(1, "11:00", "15:00"),
      row(2, "15:00", "09:00"),
      row(3, "", "12:00"),
    ]);
    expect(windows).toBeUndefined();
    expect(errors).toEqual({
      1: expect.stringMatching(/overlaps/),
      2: expect.stringMatching(/after the start/),
      3: expect.stringMatching(/both times/),
    });
  });

  it("copy one day over the others, leaving days off alone", () => {
    const rows = [row(1, "09:00", "12:00"), row(1, "13:00", "18:00"), row(2, "10:00", "11:00"), row(4, "08:00", "09:00")];
    expect(copyDay(rows, 1)).toEqual([
      row(1, "09:00", "12:00"),
      row(1, "13:00", "18:00"),
      row(2, "09:00", "12:00"),
      row(2, "13:00", "18:00"),
      row(4, "09:00", "12:00"),
      row(4, "13:00", "18:00"),
    ]);
  });
});
