import { expect, it } from "vitest";

import { PLANS, planName } from "@/features/account/plans";

it("calls a plan what the price list calls it", () => {
  for (const { id, name } of PLANS) expect(planName(id)).toBe(name);
  expect(planName("preview")).toBe("Free preview");
});

it("still has something to show for a plan it hasn't heard of", () => {
  expect(planName("founding")).toBe("Founding");
});

it("promises only what the database will hold it to", () => {
  // subscriptions.plan and subscriptions.staff_limit, migration 0009.
  for (const { id, staffLimit } of PLANS) {
    expect(id).toMatch(/^[a-z]{1,20}$/);
    if (staffLimit !== null) expect(staffLimit).toBeGreaterThan(0);
  }
});
