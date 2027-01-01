import { randomBytes } from "node:crypto";

import { afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { seenAs } from "@/features/appointments/helpers";
import { STAFF_TIME_PROBLEMS, type StaffTimeProblem } from "@/features/scheduling/types";
import { addDays, todayIn } from "@/lib/time";
import type { AppointmentStatus } from "@/types";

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
/** Changes an appointment as it stands. */
const change = async (id: string, status: AppointmentStatus, accepted?: StaffTimeProblem[]) =>
  appointmentActions.updateAppointmentStatus({
    appointmentId: id,
    status,
    seen: seenAs((await appointments.getAppointment(id))!),
    accepted,
  });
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
      const inWords = ['"Zee"', "o'dell,", "(50%", "%", "_", "f_\\s", "zoe+vip@"];
      // However the number was written down, or is read out over the phone.
      const inDigits = ["(555) 010-8888", "5550108888", "555.010.8888", "010 88 88"];
      for (const text of [...inWords, ...inDigits]) {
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

  it("answers with the last page when asked for one past the end", async () => {
    become(harbor);
    const search = { when: "past", status: null, staffId: null, text: "" } as const;
    const [first, list] = await Promise.all([
      appointments.searchAppointments({ ...search, page: 1 }),
      appointments.searchAppointments({ ...search, page: 9999 }),
    ]);
    expect(first.total).toBeGreaterThan(first.pageSize);
    expect(list).toMatchObject({
      total: first.total,
      page: Math.ceil(first.total / first.pageSize),
    });
    expect(list.appointments).toHaveLength(first.total - (list.page - 1) * list.pageSize);

    const everyone = await customers.searchCustomers({ text: "", page: 9999 });
    expect(everyone.customers.length).toBeGreaterThan(0);
    expect(everyone.page).toBe(Math.ceil(everyone.total / everyone.pageSize));
    expect(await customers.searchCustomers({ text: "nobody by this name", page: 9 })).toMatchObject({
      customers: [],
      total: 0,
      page: 1,
    });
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

  /** One of theirs exactly as it is, so that being out of date can't be what stops it. */
  const openVisit = () => {
    const open = before.appointments.find(({ status }) => status === "confirmed")!;
    return {
      appointmentId: open.id!,
      seen: {
        status: "confirmed" as const,
        startsAt: open.starts_at as string,
        staffId: open.staff_id as string,
      },
    };
  };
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
      const { appointmentId, seen } = openVisit();
      return appointmentActions.updateAppointmentStatus({ appointmentId, seen, status: "cancelled" });
    },
    "moving an appointment": async () => {
      const [me] = await getStaff();
      return appointmentActions.moveAppointment({
        ...openVisit(),
        staffId: me.id,
        date: addDays(todayIn("America/New_York", Date.now()), 2),
        time: "11:00",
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
    const [{ id, customerId, customerNote, isFirstVisit }] = waiting;
    expect(customerNote).toBe("Short at the sides");
    expect(isFirstVisit).toBe(true);
    const reported = await getReport(7);
    expect(await change(id, "confirmed")).toEqual({ appointmentId: id });

    // Too early to call it done, and the customer can see it's on.
    expect((await change(id, "completed")).error).toMatch(/too early/);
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
        seen: seenAs(current),
        accepted: [...STAFF_TIME_PROBLEMS],
      })
    ).toEqual({ appointmentId: id });
    expect(await change(id, "completed")).toEqual({ appointmentId: id });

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

    // The next time, the salon knows them.
    become(null);
    expect(await bookingActions.createBooking({ ...request, token: newToken() })).toEqual({ ok: true });
    become(northside);
    const again = (await appointments.getOpenRequests()).filter(
      ({ customer }) => customer.email === email
    );
    expect(again.map((item) => [item.customerId, item.isFirstVisit])).toEqual([[customerId, false]]);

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

describe("a visit that runs on past midnight", () => {
  const name = "Nell Night";
  afterEach(async () => {
    await harbor.client.from("customers").delete().eq("name", name);
  });

  it("is on the calendar of both days, and among the visits of the first", async () => {
    become(harbor);
    const [[person], [cut]] = await Promise.all([getStaff(), getServices()]);
    const date = addDays(todayIn("America/New_York", Date.now()), 3);
    const { appointmentId } = await appointmentActions.createAppointment({
      customerId: "",
      newCustomer: { name, email: "", phone: "" },
      serviceId: cut.id,
      staffId: person.id,
      date,
      time: "23:45",
      accepted: ["closed", "outside-hours", "break", "time-off"],
    });
    expect(cut.durationMin).toBeGreaterThan(15);

    const theirs = async (day: string) => {
      const { days } = await appointments.getCalendar({ date: day, view: "day", staffId: null });
      return days[0].columns
        .flatMap(({ placed }) => placed)
        .filter(({ appointment }) => appointment.id === appointmentId)
        .map(({ startsMin, endsMin }) => [startsMin, endsMin]);
    };
    const nextDay = addDays(date, 1);
    expect(await theirs(date)).toEqual([[23 * 60 + 45, 24 * 60]]);
    expect(await theirs(nextDay)).toEqual([[0, cut.durationMin - 15]]);
    const listed = await Promise.all([date, nextDay].map(appointments.getAppointmentsOn));
    expect(listed.map((list) => list.some(({ id }) => id === appointmentId))).toEqual([true, false]);
  });
});

describe("a time that was given to somebody else", () => {
  const FIRST = "Fay Early";
  const SECOND = "Sol Later";
  afterEach(async () => {
    await harbor.client.from("customers").delete().in("name", [FIRST, SECOND]);
  });

  it("goes back to who had it only over the other one, and only on purpose", async () => {
    become(harbor);
    const [[person], [cut]] = await Promise.all([getStaff(), getServices()]);
    const book = async (name: string) => {
      const { appointmentId } = await appointmentActions.createAppointment({
        customerId: "",
        newCustomer: { name, email: `${name.split(" ")[0]}@example.com`, phone: "(555) 010-9090" },
        serviceId: cut.id,
        staffId: person.id,
        // Before anybody is in, so that only these two can be in the way.
        date: addDays(todayIn("America/New_York", Date.now()), 2),
        time: "05:00",
        accepted: ["closed", "outside-hours", "break", "time-off"],
      });
      return appointmentId!;
    };
    const first = await book(FIRST);
    expect(await change(first, "cancelled")).toEqual({ appointmentId: first });
    await book(SECOND);

    expect((await change(first, "confirmed")).warning).toMatchObject({
      problems: ["busy"],
      message: expect.stringContaining(SECOND),
    });
    expect((await appointments.getAppointment(first))?.status).toBe("cancelled");
    expect(await change(first, "confirmed", ["busy"])).toEqual({ appointmentId: first });
    expect(await appointments.getAppointment(first)).toMatchObject({
      status: "confirmed",
      overlapAllowed: true,
    });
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
