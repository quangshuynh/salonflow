import { describe, expect, it } from "vitest";

import { describeTimeOff } from "@/features/staff/time-off";

const NEW_YORK = "America/New_York";
const say = (startsAt: string, endsAt: string) =>
  describeTimeOff({ startsAt, endsAt }, NEW_YORK);

describe("describeTimeOff", () => {
  it("names whole days by their dates, counting the last one", () => {
    expect(say("2026-06-18T04:00:00Z", "2026-06-19T04:00:00Z")).toBe("June 18, 2026");
    expect(say("2026-06-18T04:00:00Z", "2026-06-23T04:00:00Z")).toBe("June 18 – 22, 2026");
  });

  it("knows a day that a clock change made 25 hours long", () => {
    expect(say("2026-11-01T04:00:00Z", "2026-11-02T05:00:00Z")).toBe("November 1, 2026");
  });

  it("gives the times for part of a day", () => {
    expect(say("2026-06-18T17:00:00Z", "2026-06-18T19:30:00Z")).toBe(
      "June 18, 2026, 1:00 – 3:30 PM"
    );
  });

  it("gives both ends in full when it runs over several days", () => {
    expect(say("2026-06-18T17:00:00Z", "2026-06-20T13:00:00Z")).toBe(
      "June 18, 2026 at 1:00 PM to June 20, 2026 at 9:00 AM"
    );
  });
});
