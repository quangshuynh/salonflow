import { describe, expect, it } from "vitest";

import { readSelection, selectionQuery, stepsFor } from "@/features/booking/selection";
import type { BookableService, BookableStaff } from "@/features/booking/types";

const service = (id: string): BookableService => ({
  id,
  name: id,
  category: "hair",
  description: null,
  durationMin: 45,
  price: 50,
});
const person = (id: string, ...serviceIds: string[]): BookableStaff => ({
  id,
  name: id,
  role: "stylist",
  serviceIds,
});

const salon = {
  services: [service("cut"), service("color"), service("orphan")],
  staff: [person("mai", "cut", "color"), person("linh", "cut")],
};
const now = Date.parse("2026-06-17T20:00:00Z");
const at = "2026-06-23T21:15:00.000Z";
const read = (query: string) => readSelection(new URLSearchParams(query), salon, now);

describe("readSelection", () => {
  it("starts with nothing chosen", () => {
    expect(read("")).toEqual({
      service: null,
      staff: undefined,
      performers: [],
      startsAt: null,
      step: "service",
    });
  });

  it("asks who, then when, then for details", () => {
    expect(read("service=cut")).toMatchObject({ service: { id: "cut" }, step: "staff" });
    expect(read("service=cut&staff=mai")).toMatchObject({ staff: { id: "mai" }, step: "time" });
    expect(read(`service=cut&staff=any&at=${at}`)).toMatchObject({
      staff: null,
      startsAt: at,
      step: "details",
    });
  });

  it("goes to the step in the address once everything before it is chosen", () => {
    expect(read(`service=cut&staff=mai&at=${at}&step=review`).step).toBe("review");
    expect(read(`service=cut&staff=mai&at=${at}&step=service`).step).toBe("service");
    expect(read("service=cut&step=review").step).toBe("staff");
    expect(read("step=details").step).toBe("service");
    expect(read(`service=cut&staff=mai&at=${at}&step=nonsense`).step).toBe("details");
  });

  it("doesn't ask who when only one person does it", () => {
    expect(read("service=color")).toMatchObject({ staff: null, step: "time" });
    expect(read("service=color&step=staff").step).toBe("time");
    expect(read("service=color").performers.map(({ id }) => id)).toEqual(["mai"]);
  });

  it("drops choices that no longer fit together", () => {
    // Linh doesn't do color, so a changed service unpicks her.
    expect(read(`service=color&staff=linh&at=${at}`)).toMatchObject({ staff: null, step: "details" });
    expect(read(`service=cut&staff=gone&at=${at}`)).toMatchObject({
      staff: undefined,
      startsAt: null,
      step: "staff",
    });
    // Nobody does this one, so it can't be booked at all.
    expect(read("service=orphan")).toMatchObject({ service: null, step: "service" });
  });

  it("ignores times that are malformed or already gone", () => {
    expect(read("service=cut&staff=mai&at=tomorrow").startsAt).toBeNull();
    expect(read("service=cut&staff=mai&at=2026-06-17T19:00:00.000Z").startsAt).toBeNull();
  });
});

describe("selectionQuery", () => {
  it("round-trips through the address", () => {
    const chosen = read(`service=cut&staff=any&at=${at}&step=review`);
    expect(read(selectionQuery(chosen, "review"))).toEqual(chosen);
  });

  it("leaves out what isn't chosen", () => {
    expect(selectionQuery(read(""), "service")).toBe("");
    expect(selectionQuery(read("service=cut"), "staff")).toBe("service=cut&step=staff");
  });
});

describe("stepsFor", () => {
  it("counts the step about people only when there is a choice", () => {
    expect(stepsFor(read("service=cut").performers)).toHaveLength(5);
    expect(stepsFor(read("service=color").performers)).toEqual([
      "service",
      "time",
      "details",
      "review",
    ]);
    // Before a service is picked, assume the usual number.
    expect(stepsFor([])).toHaveLength(5);
  });
});
