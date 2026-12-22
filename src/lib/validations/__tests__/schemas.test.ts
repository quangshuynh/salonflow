import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";

import { appointmentSchema } from "@/lib/validations/appointment";
import { newPasswordSchema } from "@/lib/validations/auth";
import { customerSchema } from "@/lib/validations/customer";
import { closureSchema, timeOffSchema, weekSchema } from "@/lib/validations/schedule";
import { serviceSchema } from "@/lib/validations/service";
import { bookingSettingsSchema, timeZoneSchema } from "@/lib/validations/settings";

/** Which fields a value is refused for. */
function problems(schema: ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map(({ path }) => path.join(".")).sort();
}

describe("appointmentSchema", () => {
  const VALID = {
    customerId: "customer-1",
    serviceId: "service-1",
    staffId: "staff-1",
    date: "2026-05-13",
    time: "09:30",
  };
  const NEW = { name: "Avery Lee", email: "avery@example.com", phone: "555-0100" };

  it("accepts a complete appointment", () => {
    expect(problems(appointmentSchema, VALID)).toEqual([]);
  });

  it("names every missing reference at once", () => {
    const empty = { ...VALID, customerId: "", serviceId: "", staffId: "" };
    expect(problems(appointmentSchema, empty)).toEqual(["customerId", "serviceId", "staffId"]);
  });

  it("takes somebody new in place of a customer, once their details are right", () => {
    const booking = { ...VALID, customerId: "" };
    expect(problems(appointmentSchema, { ...booking, newCustomer: NEW })).toEqual([]);
    expect(
      problems(appointmentSchema, { ...booking, newCustomer: { ...NEW, email: "avery" } })
    ).toEqual(["newCustomer.email"]);
  });

  it("rejects dates and times that don't exist", () => {
    expect(problems(appointmentSchema, { ...VALID, date: "2026-02-30" })).toEqual(["date"]);
    expect(problems(appointmentSchema, { ...VALID, time: "24:00" })).toEqual(["time"]);
    expect(problems(appointmentSchema, { ...VALID, date: "", time: "" })).toEqual([
      "date",
      "time",
    ]);
  });
});

describe("newPasswordSchema", () => {
  it("refuses what the sign-in service would refuse", () => {
    const refused = (password: string) => problems(newPasswordSchema, { password });
    expect(refused("a".repeat(7))).toEqual(["password"]);
    expect(refused("a".repeat(8))).toEqual([]);
    expect(refused("a".repeat(72))).toEqual([]);
    expect(refused("a".repeat(73))).toEqual(["password"]);
    // It counts bytes, and these letters take two each.
    expect(refused("é".repeat(36))).toEqual([]);
    expect(refused("é".repeat(37))).toEqual(["password"]);
  });
});

describe("customerSchema", () => {
  const VALID = { name: "Avery Lee", email: "avery@example.com", phone: "+1 (555) 010-2030" };

  it("rejects malformed email addresses and phone characters", () => {
    expect(
      problems(customerSchema, { ...VALID, email: "not-an-email", phone: "555-FLOW" })
    ).toEqual(["email", "phone"]);
  });

  it("accepts supported phone punctuation", () => {
    expect(problems(customerSchema, VALID)).toEqual([]);
  });
});

describe("serviceSchema", () => {
  const VALID = {
    name: "Consultation",
    category: "hair",
    durationMin: 5,
    price: 0,
    description: "",
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    onlineBooking: true,
    staffIds: [],
  };

  it("rejects negative prices, non-whole durations, and unknown categories", () => {
    expect(
      problems(serviceSchema, { ...VALID, category: "massage", durationMin: 45.5, price: -1 })
    ).toEqual(["category", "durationMin", "price"]);
  });

  it("accepts valid zero-priced services at the minimum duration", () => {
    expect(problems(serviceSchema, VALID)).toEqual([]);
  });

  it("keeps buffers within what the database allows", () => {
    expect(
      problems(serviceSchema, { ...VALID, bufferBeforeMin: -5, bufferAfterMin: 121 })
    ).toEqual(["bufferAfterMin", "bufferBeforeMin"]);
  });
});

describe("weekSchema", () => {
  const window = (weekday: number, startsMin: number, endsMin: number) => ({
    weekday,
    startsMin,
    endsMin,
  });

  it("accepts a split day whose halves meet, and any day off", () => {
    expect(problems(weekSchema, [])).toEqual([]);
    expect(problems(weekSchema, [window(1, 540, 720), window(1, 720, 1080)])).toEqual([]);
  });

  it("refuses times that overlap on one day, but not on different ones", () => {
    expect(problems(weekSchema, [window(1, 540, 780), window(1, 720, 1080)])).toEqual([
      "1.startsMin",
    ]);
    expect(problems(weekSchema, [window(1, 540, 780), window(2, 720, 1080)])).toEqual([]);
  });

  it("refuses an end that isn't after the start", () => {
    expect(problems(weekSchema, [window(1, 1080, 540)])).toEqual(["0.endsMin"]);
    expect(problems(weekSchema, [window(1, 540, 540)])).toEqual(["0.endsMin"]);
  });
});

describe("closures and time off", () => {
  const CLOSED = { startsOn: "2026-12-24", endsOn: "2026-12-26", reason: "Holidays" };
  const OFF = {
    allDay: false,
    startsOn: "2026-06-18",
    endsOn: "2026-06-18",
    startsAt: "13:00",
    endsAt: "17:00",
    reason: "",
  };

  it("accepts one day or several", () => {
    expect(problems(closureSchema, CLOSED)).toEqual([]);
    expect(problems(closureSchema, { ...CLOSED, endsOn: "2026-12-24" })).toEqual([]);
    expect(problems(timeOffSchema, OFF)).toEqual([]);
  });

  it("refuses an end before the start", () => {
    expect(problems(closureSchema, { ...CLOSED, endsOn: "2026-12-23" })).toEqual(["endsOn"]);
    expect(problems(timeOffSchema, { ...OFF, endsAt: "13:00" })).toEqual(["endsOn"]);
  });

  it("ignores the times when the whole day is off", () => {
    expect(problems(timeOffSchema, { ...OFF, allDay: true, endsAt: "09:00" })).toEqual([]);
  });

  it("stops at a year, as the database does", () => {
    expect(problems(closureSchema, { ...CLOSED, endsOn: "2028-01-01" })).toEqual(["endsOn"]);
    expect(problems(timeOffSchema, { ...OFF, endsOn: "2028-01-01" })).toEqual(["endsOn"]);
  });

  it("asks for a date once, not for everything that depends on it", () => {
    expect(problems(closureSchema, { ...CLOSED, startsOn: "" })).toEqual(["startsOn"]);
  });
});

describe("bookingSettingsSchema", () => {
  const VALID = {
    enabled: true,
    slug: "glow-and-co",
    brandColor: "emerald",
    intervalMin: 15,
    minNoticeMin: 120,
    maxAdvanceDays: 60,
    changeNoticeMin: 1440,
    autoConfirm: true,
  };

  it("needs an address before booking can be turned on", () => {
    expect(problems(bookingSettingsSchema, { ...VALID, slug: "" })).toEqual(["slug"]);
    expect(problems(bookingSettingsSchema, { ...VALID, slug: "", enabled: false })).toEqual([]);
  });

  it("tidies an address it can use and refuses one it can't", () => {
    expect(bookingSettingsSchema.parse({ ...VALID, slug: " Glow-Studio " }).slug).toBe(
      "glow-studio"
    );
    for (const slug of ["ab", "-glow", "glow-", "glow studio", "glow/studio", "x".repeat(49)]) {
      expect(problems(bookingSettingsSchema, { ...VALID, slug })).toEqual(["slug"]);
    }
  });

  it("refuses settings the database would", () => {
    expect(
      problems(bookingSettingsSchema, {
        ...VALID,
        brandColor: "beige",
        intervalMin: 7,
        maxAdvanceDays: 0,
      })
    ).toEqual(["brandColor", "intervalMin", "maxAdvanceDays"]);
  });
});

describe("timeZoneSchema", () => {
  it("accepts places, not offsets or nonsense", () => {
    expect(problems(timeZoneSchema, "America/Chicago")).toEqual([]);
    expect(problems(timeZoneSchema, "Mars/Olympus")).toEqual([""]);
    expect(problems(timeZoneSchema, "")).toEqual([""]);
  });
});
