import { randomBytes } from "node:crypto";

import { afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { STAFF_TIME_PROBLEMS } from "@/features/scheduling/types";
import { addDays, todayIn } from "@/lib/time";

import { everyOwner, readAll, stranger, type Owner, type Row } from "./salons";

/**
 * The app's own queries and actions, against a real database, as whoever is
 * signed in. What a page asks for and what a form sends are the same here;
 * only the session cookie is replaced, by a client that has signed in.
 */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { createClient } = await import("@/lib/db/server");
const { getReport, getToday } = await import("@/features/analytics/queries");
const appointments = await import("@/features/appointments/queries");
const appointmentActions = await import("@/features/appointments/actions");
const booking = await import("@/features/booking/queries");
const bookingActions = await import("@/features/booking/actions");
const customers = await import("@/features/customers/queries");
const customerActions = await import("@/features/customers/actions");
const { getServices } = await import("@/features/services/queries");
const serviceActions = await import("@/features/services/actions");
const settingsActions = await import("@/features/settings/actions");
const { getStaff } = await import("@/features/staff/queries");
const staffActions = await import("@/features/staff/actions");

const session = vi.mocked(createClient);
const become = (who: Owner | null) =>
  session.mockResolvedValue((who?.client ?? stranger()) as Awaited<ReturnType<typeof createClient>>);

let harbor: Owner;
let northside: Owner;
let lumen: Owner;

beforeAll(async () => {
  [harbor, northside, lumen] = await everyOwner();
});
beforeEach(() => {
  const { url, key } = inject("stack");
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
  // Refusals are logged on purpose; they'd only drown out a real failure here.
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const newToken = () => randomBytes(32).toString("base64url");
const customerCalled = async (owner: Owner, name: string) => {
  const { data } = await owner.client.from("customers").select("id").eq("name", name).single();
  return data!.id as string;
};

describe("searching", () => {
  it("finds a customer by any part of what they typed, punctuation and all", async () => {
    become(harbor);
    const name = 'Zoë "Zee" O\'Dell, (50% off_\\season)';
    const contact = { name, email: "zoe+vip@example.com", phone: "(555) 010-8888" };
    expect(await customerActions.createCustomer(contact)).toEqual({});
    try {
      for (const text of ['"Zee"', "o'dell,", "(50%", "%", "_", "f_\\s", "zoe+vip@", "(555) 010-8888"]) {
        const { customers: found, total } = await customers.searchCustomers({ text });
        expect(found.map((customer) => customer.name), text).toEqual([name]);
        expect(total).toBe(1);
      }
    } finally {
      await customerActions.deleteCustomer(await customerCalled(harbor, name));
    }
  });

  it("narrows appointments down to a customer's, and counts all of them", async () => {
    become(harbor);
    const search = { status: null, staffId: null, page: 1, text: "o'neill" };
    const [past, upcoming] = await Promise.all([
      appointments.searchAppointments({ ...search, when: "past" }),
      appointments.searchAppointments({ ...search, when: "upcoming" }),
    ]);
    const found = [...past.appointments, ...upcoming.appointments];
    expect(new Set(found.map(({ customer }) => customer.name))).toEqual(new Set(["Percy O'Neill"]));

    const all = await appointments.getCustomerAppointments(
      await customerCalled(harbor, "Percy O'Neill")
    );
    expect(past.total + upcoming.total).toBe(all.length);
  });
});

describe("what an owner's pages read", () => {
  it("adds up to their own salon's rows and nobody else's", async () => {
    for (const owner of [harbor, northside, lumen]) {
      become(owner);
      const [rows, report, today, team, services] = await Promise.all([
        readAll(owner.client, "appointments"),
        getReport(91),
        getToday(),
        getStaff(),
        getServices(),
      ]);
      // Everything they have on record fits inside thirteen weeks.
      const taken = rows
        .filter(({ status }) => status === "completed")
        .reduce((sum, row) => sum + (row.price_cents as number), 0);
      expect(report.totals.revenue).toBeCloseTo(taken / 100);
      expect(report.staff.map(({ member }) => member.id).sort()).toEqual(
        team.map(({ id }) => id).sort()
      );
      expect(today.team.map(({ member }) => member.id).sort()).toEqual(
        team.map(({ id }) => id).sort()
      );
      expect(services.length).toBeGreaterThan(0);
      const mine = new Set(rows.map(({ id }) => id));
      expect(today.appointments.every(({ id }) => mine.has(id))).toBe(true);
    }
  });

  it("compares takings only with a stretch the salon was there for", async () => {
    // Nine weeks of records: two whole months to compare, but not two quarters.
    become(harbor);
    const [month, quarter] = await Promise.all([getReport(28), getReport(91)]);
    expect(month.previous?.completed).toBeGreaterThan(0);
    expect(quarter.totals.completed).toBeGreaterThan(month.totals.completed);
    expect(quarter.previous).toBeNull();
  });
});

describe("another salon's records, by their real ids", () => {
  const TABLES = [
    "appointments",
    "business_closures",
    "customers",
    "services",
    "staff",
    "staff_hours",
    "staff_breaks",
    "staff_services",
    "staff_time_off",
  ] as const;
  let before: Record<(typeof TABLES)[number], Row[]>;
  const snapshot = async () =>
    Object.fromEntries(
      await Promise.all(TABLES.map(async (table) => [table, await readAll(northside.client, table)]))
    ) as typeof before;
  /** The first of Northside's rows, and who Harbor's owner has no business touching. */
  const theirs = (table: (typeof TABLES)[number]) => before[table][0].id!;

  beforeAll(async () => {
    before = await snapshot();
  });
  beforeEach(() => become(harbor));

  it("read like records that don't exist", async () => {
    const appointment = theirs("appointments");
    expect(await customers.getCustomerById(theirs("customers"))).toBeUndefined();
    expect(await appointments.getCustomerAppointments(theirs("customers"))).toEqual([]);
    expect(await appointments.getAppointment(appointment)).toBeNull();
    expect(await appointments.getAppointmentHistory(appointment)).toEqual([]);
    expect(await appointmentActions.loadAppointment(appointment)).toEqual({
      error: "Appointment not found.",
    });
  });

  const contact = { name: "Taken over", email: "taken@example.com", phone: "(555) 010-0000" };
  const service = {
    name: "Taken over",
    category: "hair" as const,
    durationMin: 30,
    price: 1,
    description: "",
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    onlineBooking: true,
    staffIds: [],
  };
  const attempts: Record<string, () => Promise<{ error?: string }>> = {
    "renaming a customer": () => customerActions.updateCustomer(theirs("customers"), contact),
    "deleting a customer": () => customerActions.deleteCustomer(theirs("customers")),
    "changing an appointment's status": () => {
      const open = before.appointments.find(({ status }) => status === "confirmed")!;
      return appointmentActions.updateAppointmentStatus(open.id!, "cancelled");
    },
    "moving an appointment": async () => {
      const open = before.appointments.find(({ status }) => status === "confirmed")!;
      const [me] = await getStaff();
      return appointmentActions.moveAppointment({
        appointmentId: open.id!,
        staffId: me.id,
        date: addDays(todayIn("America/New_York", Date.now()), 2),
        time: "11:00",
        seenStartsAt: open.starts_at as string,
        accepted: [...STAFF_TIME_PROBLEMS],
      });
    },
    "writing a note on an appointment": () =>
      appointmentActions.saveAppointmentNote(theirs("appointments"), "Taken over"),
    "editing a service": () => serviceActions.updateService(theirs("services"), service),
    "taking a service off the menu": () => serviceActions.setServiceActive(theirs("services"), false),
    "deleting a service": () => serviceActions.deleteService(theirs("services")),
    "editing a staff member": () =>
      staffActions.updateStaff(theirs("staff"), {
        name: "Taken over",
        role: "stylist",
        onlineBooking: true,
        serviceIds: [],
      }),
    "taking somebody off the team": () => staffActions.setStaffActive(theirs("staff"), false),
    "deleting a staff member": () => staffActions.deleteStaff(theirs("staff")),
    "changing somebody's hours": () =>
      staffActions.saveStaffSchedule(theirs("staff"), {
        followsBusinessHours: true,
        hours: [],
        breaks: [],
      }),
    "giving somebody time off": () =>
      staffActions.addTimeOff(theirs("staff"), {
        startsOn: addDays(todayIn("America/Chicago", Date.now()), 3),
        endsOn: addDays(todayIn("America/Chicago", Date.now()), 3),
        reason: "",
      } as Parameters<typeof staffActions.addTimeOff>[1]),
    "taking back time off": () => staffActions.removeTimeOff(theirs("staff_time_off")),
    "opening on a closed day": () => settingsActions.removeClosure(theirs("business_closures")),
  };

  it.each(Object.keys(attempts))("%s is refused", async (name) => {
    expect((await attempts[name]()).error).toEqual(expect.any(String));
  });

  it("can't be booked together with one's own", async () => {
    const [mine] = await getServices();
    const [me] = await getStaff();
    const { customers: people } = await customers.searchCustomers();
    const good = {
      customerId: people[0].id,
      serviceId: mine.id,
      staffId: me.id,
      date: addDays(todayIn("America/New_York", Date.now()), 2),
      time: "11:00",
      accepted: [...STAFF_TIME_PROBLEMS],
    };
    const count = (await readAll(harbor.client, "appointments")).length;
    for (const forged of [
      { customerId: theirs("customers") },
      { serviceId: theirs("services") },
      { staffId: theirs("staff") },
    ]) {
      const result = await appointmentActions.createAppointment({ ...good, ...forged });
      expect(result.error, JSON.stringify(forged)).toEqual(expect.any(String));
      expect(result.appointmentId).toBeUndefined();
    }
    expect(await readAll(harbor.client, "appointments")).toHaveLength(count);
  });

  it("are all just as they were", async () => {
    expect(await snapshot()).toEqual(before);
  });
});

describe("a booking, from the public page to the salon's reports", () => {
  const name = "Priya Raman";
  const email = "priya.raman.e2e@example.com";
  const slug = "northside-barbers";
  const token = newToken();

  it("goes through every hand it should", async () => {
    // Somebody without an account picks a time from the page.
    become(null);
    const salon = (await booking.getSalonPage(slug))!;
    const fade = salon.services.find((item) => item.name === "Fade")!;
    const ask = { slug, serviceId: fade.id, staffId: null, days: 14 };
    const today = todayIn(salon.timeZone, Date.now());
    const { days } = (await booking.getAvailability({ ...ask, from: today }))!;
    const [startsAt] = days.filter(({ date }) => date > today).flatMap(({ times }) => times);
    const request = {
      token,
      slug,
      serviceId: fade.id,
      staffId: null,
      startsAt,
      price: fade.price,
      contact: { name, email, phone: "(555) 010-8181", note: "Short at the sides" },
    };
    expect(await bookingActions.createBooking(request)).toEqual({ ok: true });
    // Pressing the button twice, or a retry after a lost answer, books once.
    expect(await bookingActions.createBooking(request)).toEqual({ ok: true });
    expect((await booking.getBooking(token))?.status).toBe("pending");
    expect((await booking.getAvailability({ ...ask, from: today, token }))).not.toBeNull();

    // The salon finds the request waiting, and says yes.
    become(northside);
    const waiting = (await appointments.getOpenRequests()).filter(
      ({ customer }) => customer.email === email
    );
    expect(waiting).toHaveLength(1);
    const [{ id, customerId, customerNote }] = waiting;
    expect(customerNote).toBe("Short at the sides");
    const reported = await getReport(7);
    expect(await appointmentActions.updateAppointmentStatus(id, "confirmed")).toEqual({});

    // Too early to call it done, and the customer can see it's on.
    expect((await appointmentActions.updateAppointmentStatus(id, "completed")).error).toMatch(
      /too early/
    );
    become(null);
    expect((await booking.getBooking(token))?.status).toBe("confirmed");

    // Neighbours see nothing of it.
    become(harbor);
    expect(await appointments.getAppointment(id)).toBeNull();
    expect((await customers.searchCustomers({ text: email })).total).toBe(0);

    // They come in today after all, and pay.
    become(northside);
    const current = (await appointments.getAppointment(id))!;
    expect(
      await appointmentActions.moveAppointment({
        appointmentId: id,
        staffId: current.staffId,
        date: today,
        time: "08:00",
        seenStartsAt: current.startsAt,
        accepted: [...STAFF_TIME_PROBLEMS],
      })
    ).toEqual({ appointmentId: id });
    expect(await appointmentActions.updateAppointmentStatus(id, "completed")).toEqual({});

    const events = await appointments.getAppointmentHistory(id);
    expect(events.map(({ kind, actor, toStatus }) => [kind, actor, toStatus])).toEqual([
      ["booked", "customer", "pending"],
      ["status", "staff", "confirmed"],
      ["moved", "staff", null],
      ["status", "staff", "completed"],
    ]);
    expect(await customers.getCustomerById(customerId)).toMatchObject({
      name,
      totalVisits: 1,
      totalSpent: fade.price,
    });
    const after = await getReport(7);
    expect(after.totals.revenue - reported.totals.revenue).toBeCloseTo(fade.price);

    // The link still opens, and has nothing left to change.
    become(null);
    expect(await booking.getBooking(token)).toMatchObject({ status: "completed", canChange: false });
    expect(await bookingActions.cancelBooking(token)).toMatchObject({
      ok: false,
      reason: "not_changeable",
    });
  });

  it("goes to one person when several want the same time at once", async () => {
    become(null);
    const salon = (await booking.getSalonPage(slug))!;
    const shave = salon.services.find((item) => item.name === "Hot Towel Shave")!;
    const today = todayIn(salon.timeZone, Date.now());
    const { days } = (await booking.getAvailability({
      slug,
      serviceId: shave.id,
      staffId: null,
      from: today,
      days: 14,
    }))!;
    const [startsAt] = days.filter(({ date }) => date > today).flatMap(({ times }) => times);
    const results = await Promise.all(
      ["a", "b", "c", "d"].map((who) =>
        bookingActions.createBooking({
          token: newToken(),
          slug,
          serviceId: shave.id,
          staffId: null,
          startsAt,
          price: shave.price,
          contact: { name, email: `rush.${who}@example.com`, phone: "(555) 010-8282", note: "" },
        })
      )
    );
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    const refused = results.flatMap((result) => (result.ok ? [] : [result.reason]));
    expect(refused).toEqual(["slot_unavailable", "slot_unavailable", "slot_unavailable"]);
  });

  afterEach(async () => {
    await northside.client
      .from("customers")
      .delete()
      .or(`email.eq.${email},email.like.rush.%@example.com`);
  });
});

describe("a salon that doesn't take bookings online", () => {
  it("has no page for strangers or for other salons, and a preview for its own team", async () => {
    become(null);
    expect(await booking.getSalonPage("lumen-skin")).toBeNull();
    become(harbor);
    expect(await booking.getSalonPage("lumen-skin")).toBeNull();
    become(lumen);
    expect(await booking.getSalonPage("lumen-skin")).toMatchObject({ acceptingBookings: false });
  });
});
