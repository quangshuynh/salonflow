import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";

import { appointmentSchema } from "@/lib/validations/appointment";
import { newPasswordSchema } from "@/lib/validations/auth";
import { bookingContactSchema } from "@/lib/validations/booking";
import { customerSchema } from "@/lib/validations/customer";
import { closureSchema, timeOffSchema, weekSchema } from "@/lib/validations/schedule";
import { serviceSchema } from "@/lib/validations/service";
import {
  bookingSettingsSchema,
  businessProfileSchema,
  timeZoneSchema,
} from "@/lib/validations/settings";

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

describe("bookingContactSchema", () => {
  const VALID = {
    name: "Avery Lee",
    email: "avery@example.com",
    phone: "(555) 010-2030",
    note: "",
  };

  it("takes a phone number the way phones and address books copy it", () => {
    const read = (phone: string) => bookingContactSchema.parse({ ...VALID, phone }).phone;
    // Marks nobody can see, spaces that don't break, and somebody's nicer dash.
    expect(read("\u202a+1\u00a0(555)\u00a0010\u20112030\u202c")).toBe("+1 (555) 010-2030");
    expect(read(" 555\u2013010\u20132030 ")).toBe("555-010-2030");
    expect(read("\uff0b1 555\u2009010 2030")).toBe("+1 555 010 2030");
  });

  it("takes the extension of somebody who books from work", () => {
    const read = (phone: string) => bookingContactSchema.parse({ ...VALID, phone }).phone;
    expect(read("555-010-2030 x12")).toBe("555-010-2030 x12");
    expect(read("(555) 010-2030, Ext. 12")).toBe("(555) 010-2030 x12");
    expect(read("555 010 2030 extension 4401")).toBe("555 010 2030 x4401");
  });

  it("still wants a whole number, and nothing but one", () => {
    const wrong = ["555-01", "555-01 x2030", "\u202a\u202c", "555-FLOWERS", "555 010 2030 x", "call me"];
    for (const phone of ["", ...wrong, "5".repeat(31)]) {
      expect(problems(bookingContactSchema, { ...VALID, phone })).toContain("phone");
    }
  });
});

describe("customerSchema", () => {
  const VALID = { name: "Avery Lee", email: "avery@example.com", phone: "+1 (555) 010-2030" };

  it("takes somebody who walks in and gives nothing but a name", () => {
    expect(customerSchema.parse({ name: " Bo ", email: " ", phone: "" })).toEqual({
      name: "Bo",
      email: "",
      phone: "",
    });
  });

  it("refuses details that can't be right, and nobody at all", () => {
    const wrong = { name: " ", email: "not-an-email", phone: "555-FLOW" };
    expect(problems(customerSchema, wrong)).toEqual(["email", "name", "phone"]);
    expect(problems(customerSchema, { ...VALID, phone: "555-01" })).toEqual(["phone"]);
    expect(problems(customerSchema, { ...VALID, name: "a".repeat(101) })).toEqual(["name"]);
  });

  it("reads what is there just as the booking page would", () => {
    const typed = {
      name: " Avery Lee ",
      email: " avery@example.com ",
      phone: "555.010\u20112030, ext. 4",
    };
    const booked = bookingContactSchema.parse({ ...typed, note: "" });
    expect(booked.phone).toBe("555.010-2030 x4");
    expect({ ...customerSchema.parse(typed), note: "" }).toEqual(booked);
  });
});

describe("businessProfileSchema", () => {
  const VALID = {
    name: "Glow & Co.",
    email: "hello@glow.example.com",
    phone: "(555) 010-0100",
    address: "12 Alder Street, Portland",
    about: "",
  };

  it("reads the salon's own number and address as it does everybody's", () => {
    const typed = { ...VALID, email: " hello@glow.example.com ", phone: "555.010\u20110100" };
    expect(businessProfileSchema.parse(typed)).toMatchObject({
      email: "hello@glow.example.com",
      phone: "555.010-0100",
    });
  });

  it("wants both, because customers are shown them", () => {
    expect(problems(businessProfileSchema, { ...VALID, email: "", phone: "" })).toEqual([
      "email",
      "phone",
    ]);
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

  it("accepts a split day, and any day off", () => {
    expect(problems(weekSchema, [])).toEqual([]);
    expect(problems(weekSchema, [window(1, 540, 720), window(1, 780, 1080)])).toEqual([]);
  });

  it("joins times that meet, which the database only takes as one", () => {
    expect(weekSchema.parse([window(1, 540, 720), window(1, 720, 1080)])).toEqual([
      window(1, 540, 1080),
    ]);
    // In whatever order they were typed, however many there are.
    expect(
      weekSchema.parse([
        window(2, 720, 900),
        window(1, 540, 720),
        window(2, 540, 720),
        window(2, 960, 1080),
        window(2, 900, 930),
      ])
    ).toEqual([window(1, 540, 720), window(2, 540, 930), window(2, 960, 1080)]);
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
  const closures = closureSchema("2026-06-16");
  const timeOff = timeOffSchema("2026-06-16");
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
    expect(problems(closures, CLOSED)).toEqual([]);
    expect(problems(closures, { ...CLOSED, endsOn: "2026-12-24" })).toEqual([]);
    expect(problems(timeOff, OFF)).toEqual([]);
  });

  it("refuses an end before the start", () => {
    expect(problems(closures, { ...CLOSED, endsOn: "2026-12-23" })).toEqual(["endsOn"]);
    expect(problems(timeOff, { ...OFF, endsAt: "13:00" })).toEqual(["endsOn"]);
  });

  it("ignores the times when the whole day is off", () => {
    expect(problems(timeOff, { ...OFF, allDay: true, endsAt: "09:00" })).toEqual([]);
  });

  it("stops at a year, as the database does", () => {
    expect(problems(closures, { ...CLOSED, endsOn: "2028-01-01" })).toEqual(["endsOn"]);
    expect(problems(timeOff, { ...OFF, endsOn: "2028-01-01" })).toEqual(["endsOn"]);
  });

  it("notices a year that can't be meant", () => {
    const on = (startsOn: string, endsOn = startsOn) => ({ startsOn, endsOn });
    // Nothing would be listed, and nothing would change.
    expect(problems(closures, { ...CLOSED, ...on("2016-12-24") })).toEqual(["endsOn"]);
    expect(problems(timeOff, { ...OFF, ...on("2026-06-15") })).toEqual(["endsOn"]);
    expect(problems(closures, { ...CLOSED, ...on("2206-12-24") })).toEqual(["startsOn"]);
    expect(problems(timeOff, { ...OFF, ...on("2028-06-17") })).toEqual(["startsOn"]);
    // Today counts, and so does what began before it.
    expect(problems(closures, { ...CLOSED, ...on("2026-06-16") })).toEqual([]);
    expect(problems(closures, { ...CLOSED, ...on("2026-06-01", "2026-06-16") })).toEqual([]);
    expect(problems(closures, { ...CLOSED, ...on("2028-06-15") })).toEqual([]);
  });

  it("asks for a date once, not for everything that depends on it", () => {
    expect(problems(closures, { ...CLOSED, startsOn: "" })).toEqual(["startsOn"]);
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
    // What a salon has until it chooses.
    expect(problems(timeZoneSchema, "UTC")).toEqual([""]);
  });
});
