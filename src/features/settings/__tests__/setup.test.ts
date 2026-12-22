import { describe, expect, it } from "vitest";

import { setupSteps } from "@/features/settings/setup";
import { service, staffMember } from "@/test/fixtures";

type Salon = Parameters<typeof setupSteps>[0];

const ready: Salon = {
  settings: { timeZone: "America/Chicago", onlineBookingEnabled: true },
  hours: [{ weekday: 1, startsMin: 540, endsMin: 1080 }],
  services: [service({ id: "cut" })],
  team: [staffMember({ id: "mai" })],
  performs: { mai: ["cut"] },
};
const left = (details: Partial<Salon>) =>
  setupSteps({ ...ready, ...details })
    .filter(({ done }) => !done)
    .map(({ id }) => id);

describe("setupSteps", () => {
  it("has nothing left for a salon that is taking bookings", () => {
    expect(left({})).toEqual([]);
  });

  it("starts a new salon with everything to do, in the order that works", () => {
    const steps = left({
      settings: { timeZone: "UTC", onlineBookingEnabled: false },
      hours: [],
      services: [],
      team: [],
      performs: {},
    });
    expect(steps).toEqual(["time-zone", "hours", "services", "team", "online-booking"]);
  });

  it("isn't satisfied by a service nobody performs", () => {
    expect(left({ performs: {} })).toEqual(["team"]);
    expect(left({ performs: { mai: ["something-else"] } })).toEqual(["team"]);
  });

  it("doesn't count people who have left, or services no longer offered", () => {
    expect(left({ team: [staffMember({ id: "mai", isActive: false })] })).toEqual(["team"]);
    expect(left({ services: [service({ id: "cut", isActive: false })] })).toEqual([
      "services",
      "team",
    ]);
  });
});
