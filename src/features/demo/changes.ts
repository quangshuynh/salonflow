import { deflateRawSync, inflateRawSync } from "node:zlib";

import { z } from "zod";

import { stillRequested } from "@/features/appointments/helpers";
import { demoHistory, withVisits, type DemoSalon } from "@/features/demo/dataset";
import { MINUTE_MS } from "@/lib/time";
import type { Appointment, AppointmentEvent, Customer } from "@/types";

/**
 * What a visitor has done to the demo salon, as a list of things that
 * happened. It lives in a cookie in their own browser, so everybody gets the
 * whole product to play with and nobody sees anybody else's changes, without
 * a database or an account.
 *
 * The list is replayed over the generated salon on each request, which also
 * gives every appointment its history for free.
 *
 * The cookie is the visitor's to edit. Nothing here is a secret or a
 * permission: the worst they can do is confuse their own demo. The lengths
 * only keep nonsense out; each is at least what the forms allow.
 */

const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const instant = z.number().int().min(0).max(8.64e15);
const actor = z.enum(["staff", "customer"]);
const status = z.enum(["pending", "confirmed", "completed", "cancelled", "no-show"]);

const changeSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("book"),
    when: instant,
    id,
    by: actor,
    staff: id,
    service: id,
    startsAt: instant,
    status,
    /** An existing customer, or null for the person in `contact`. */
    customer: id.nullable(),
    contact: z
      .object({
        name: z.string().max(100),
        email: z.string().max(254),
        phone: z.string().max(50),
      })
      .nullable(),
    requested: z.boolean().nullable(),
    note: z.string().max(1000).nullable(),
    overlap: z.boolean(),
  }),
  z.object({
    type: z.literal("status"),
    when: instant,
    id,
    by: actor,
    from: status,
    to: status,
    /** Put back over whoever has the time by now. */
    overlap: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("move"),
    when: instant,
    id,
    by: actor,
    from: instant,
    fromStaff: id,
    startsAt: instant,
    staff: id,
    overlap: z.boolean(),
    /** The salon has to confirm it again. */
    reopened: z.boolean().optional(),
    /** Online bookings: whether the new person was asked for. */
    requested: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("note"),
    when: instant,
    id,
    text: z.string().max(1000),
  }),
]);

const changesSchema = z.object({
  /** When the visitor first changed something. */
  since: instant,
  list: z.array(changeSchema).max(200),
});

export type DemoChange = z.infer<typeof changeSchema>;
export type DemoChanges = z.infer<typeof changesSchema>;

/** Browsers stop at 4,096 bytes per cookie, name and attributes included. */
const MAX_COOKIE_LENGTH = 3800;
const MAX_UNPACKED_BYTES = 128 * 1024;

/** Null when it no longer fits, or couldn't be read back. */
export function encodeChanges(changes: DemoChanges): string | null {
  if (!changesSchema.safeParse(changes).success) return null;
  const encoded = deflateRawSync(JSON.stringify(changes), { level: 9 }).toString("base64url");
  return encoded.length <= MAX_COOKIE_LENGTH ? encoded : null;
}

/** Null for anything that isn't a list of changes, which starts a new demo. */
export function decodeChanges(value: string | undefined): DemoChanges | null {
  if (!value) return null;
  try {
    const unpacked = inflateRawSync(Buffer.from(value, "base64url"), {
      maxOutputLength: MAX_UNPACKED_BYTES,
    });
    return changesSchema.safeParse(JSON.parse(unpacked.toString("utf8"))).data ?? null;
  } catch {
    return null;
  }
}

/** The salon after everything the visitor did to it. */
export function applyChanges(
  salon: DemoSalon,
  { list }: DemoChanges,
  now: number
): DemoSalon {
  if (list.length === 0) return salon;

  const appointments = new Map(salon.appointments.map((item) => [item.id, item]));
  const customers = new Map(salon.customers.map((item) => [item.id, item]));

  for (const change of list) {
    if (change.type === "book") {
      const added = toAppointment(change, salon);
      if (!added || appointments.has(added.id)) continue;
      if (!customers.has(added.customerId)) {
        if (!change.contact) continue;
        customers.set(added.customerId, toCustomer(added.customerId, change.contact, change.when));
      }
      appointments.set(added.id, added);
      continue;
    }

    const current = appointments.get(change.id);
    if (!current) continue;
    if (change.type === "status") {
      appointments.set(change.id, {
        ...current,
        status: change.to,
        overlapAllowed: change.overlap ?? current.overlapAllowed,
      });
    } else if (change.type === "note") {
      appointments.set(change.id, { ...current, staffNote: change.text || null });
    } else if (salon.team.some((member) => member.id === change.staff)) {
      const length = Date.parse(current.endsAt) - Date.parse(current.startsAt);
      appointments.set(change.id, {
        ...current,
        staffId: change.staff,
        startsAt: new Date(change.startsAt).toISOString(),
        endsAt: new Date(change.startsAt + length).toISOString(),
        overlapAllowed: change.overlap,
        status: change.reopened ? "pending" : current.status,
        staffRequested: change.requested ?? stillRequested(current, change.staff),
      });
    }
  }

  const all = [...appointments.values()].sort(
    (a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id)
  );
  return {
    ...salon,
    appointments: all,
    customers: withVisits([...customers.values()], all, now),
  };
}

function toAppointment(
  change: Extract<DemoChange, { type: "book" }>,
  salon: DemoSalon
): Appointment | null {
  const service = salon.services.find((item) => item.id === change.service);
  if (!service || !salon.team.some((member) => member.id === change.staff)) return null;
  const online = change.by === "customer";
  return {
    id: change.id,
    customerId: change.customer ?? newCustomerId(change.id),
    staffId: change.staff,
    serviceId: change.service,
    startsAt: new Date(change.startsAt).toISOString(),
    endsAt: new Date(change.startsAt + service.durationMin * MINUTE_MS).toISOString(),
    status: change.status,
    price: service.price,
    source: online ? "online" : "staff",
    staffRequested: online ? change.requested : null,
    contactName: online ? (change.contact?.name ?? null) : null,
    contactPhone: online ? (change.contact?.phone ?? null) : null,
    customerNote: online ? change.note : null,
    staffNote: online ? null : change.note,
    bufferBeforeMin: service.bufferBeforeMin,
    bufferAfterMin: service.bufferAfterMin,
    overlapAllowed: change.overlap,
    createdAt: new Date(change.when).toISOString(),
  };
}

/** The customer record made for somebody new when they book. */
export function newCustomerId(appointmentId: string): string {
  return appointmentId.replace(/^apt-/, "cus-");
}

function toCustomer(
  customerId: string,
  contact: { name: string; email: string; phone: string },
  when: number
): Customer {
  return {
    id: customerId,
    ...contact,
    createdAt: new Date(when).toISOString(),
    lastVisit: null,
    nextVisit: null,
    totalVisits: 0,
    totalSpent: 0,
    noShows: 0,
  };
}

/** What happened to one appointment, oldest first. */
export function historyOf(
  appointmentId: string,
  changes: DemoChanges | null,
  now: number
): AppointmentEvent[] {
  const own = (changes?.list ?? []).filter(
    (change) => change.id === appointmentId && change.type !== "note"
  );
  // From the visitor's first change on, theirs is the only version.
  const events = demoHistory(appointmentId, own[0]?.when ?? now);

  const add = (
    change: DemoChange,
    details: Pick<AppointmentEvent, "kind"> & Partial<AppointmentEvent>
  ) =>
    events.push({
      id: `${appointmentId}-v${events.length + 1}`,
      actor: "by" in change ? change.by : "staff",
      actorName: null,
      createdAt: new Date(change.when).toISOString(),
      fromStatus: null,
      toStatus: null,
      fromStartsAt: null,
      toStartsAt: null,
      fromStaffId: null,
      toStaffId: null,
      ...details,
    });

  for (const change of own) {
    if (change.type === "book") {
      add(change, {
        kind: "booked",
        toStatus: change.status,
        toStartsAt: new Date(change.startsAt).toISOString(),
        toStaffId: change.staff,
      });
    } else if (change.type === "status") {
      add(change, { kind: "status", fromStatus: change.from, toStatus: change.to });
    } else if (change.type === "move") {
      add(change, {
        kind: "moved",
        fromStartsAt: new Date(change.from).toISOString(),
        toStartsAt: new Date(change.startsAt).toISOString(),
        fromStaffId: change.fromStaff,
        toStaffId: change.staff,
      });
      if (change.reopened) {
        add(change, { kind: "status", fromStatus: "confirmed", toStatus: "pending" });
      }
    }
  }
  return events;
}
