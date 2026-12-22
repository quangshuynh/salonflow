import { createHash } from "node:crypto";

import type { BookingRefusal } from "@/features/booking/errors";
import type {
  Booking,
  Cancellation,
  SalonIdentity,
  SalonPage,
} from "@/features/booking/types";
import { historyOf, type DemoChange, type DemoChanges } from "@/features/demo/changes";
import type { DemoSalon } from "@/features/demo/dataset";
import { findAvailability } from "@/features/scheduling/availability";
import type { AvailabilityQuery, Interval } from "@/features/scheduling/types";
import { addDays, MINUTE_MS, todayIn, toZoned } from "@/lib/time";
import { bookingTokenSchema, type BookingContact } from "@/lib/validations/booking";
import type { Appointment } from "@/types";

/**
 * The public booking functions for the demo salon. A real salon's are written
 * in SQL (migration 0007); these follow the same rules in the same order, on
 * top of the same availability engine, and return the change to record
 * instead of making it.
 */

type Refused = { refused: BookingRefusal };
/** `existing` when there is nothing left to do and this is how it stands. */
type Outcome = { change: DemoChange } | { existing: Booking } | Refused;
/** With what the visitor did to it, where that matters. */
type SalonNow = DemoSalon & { changes?: DemoChanges | null };

const DAY_MS = 86_400_000;
const LINK_LIFETIME_MS = 30 * DAY_MS;
const MAX_UPCOMING = 5;
const MAX_MOVES_A_DAY = 5;

/** A booking's id follows from its link, so the link itself isn't kept. */
function appointmentIdFor(token: string): string {
  return `apt-${createHash("sha256").update(token).digest("base64url").slice(0, 14)}`;
}

function isOpen({ status }: Appointment): boolean {
  return status === "pending" || status === "confirmed";
}

function identity({ business }: DemoSalon): SalonIdentity {
  return {
    slug: business.slug!,
    name: business.name,
    brandColor: business.brandColor,
    email: business.email,
    phone: business.phone,
    address: business.address,
    timeZone: business.timeZone,
    acceptingBookings: business.onlineBookingEnabled,
    changeNoticeMin: business.bookingChangeNoticeMin,
    maxAdvanceDays: business.bookingMaxAdvanceDays,
  };
}

export function demoSalonPage(salon: DemoSalon, now: number): SalonPage {
  const { business } = salon;
  const today = todayIn(business.timeZone, now);
  const lastDate = addDays(today, business.bookingMaxAdvanceDays);
  const services = salon.services.filter((service) => service.isActive && service.onlineBooking);
  const offered = new Set(services.map(({ id }) => id));
  const staff = salon.team
    .filter((person) => person.isActive && person.onlineBooking)
    .map(({ id, name, role, serviceIds }) => ({
      id,
      name,
      role,
      serviceIds: serviceIds.filter((serviceId) => offered.has(serviceId)),
    }))
    .filter(({ serviceIds }) => serviceIds.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    ...identity(salon),
    about: business.about || null,
    autoConfirm: business.bookingAutoConfirm,
    hours: salon.hours,
    closures: salon.closures
      .filter(({ startsOn, endsOn }) => endsOn >= today && startsOn <= lastDate)
      .map(({ startsOn, endsOn, reason }) => ({ startsOn, endsOn, reason })),
    services: services
      .filter(({ id }) => staff.some(({ serviceIds }) => serviceIds.includes(id)))
      .map(({ id, name, category, description, durationMin, price }) => ({
        id,
        name,
        category,
        description,
        durationMin,
        price,
      })),
    staff,
  };
}

export function demoSchedule(
  salon: DemoSalon,
  serviceId: string,
  /** A booking being moved, whose own time counts as free. */
  moving?: string
): Omit<AvailabilityQuery, "from" | "days" | "now"> | null {
  const { business } = salon;
  const service = salon.services.find(({ id }) => id === serviceId);
  if (!service || !service.isActive || !service.onlineBooking) return null;

  return {
    timeZone: business.timeZone,
    service,
    rules: {
      intervalMin: business.bookingIntervalMin,
      minNoticeMin: business.bookingMinNoticeMin,
      maxAdvanceDays: business.bookingMaxAdvanceDays,
    },
    closures: salon.closures,
    staff: salon.team
      .filter(
        (person) =>
          person.isActive && person.onlineBooking && person.serviceIds.includes(serviceId)
      )
      .map((person) => ({
        staffId: person.id,
        hours: person.hours,
        breaks: person.breaks,
        busy: busyTimes(salon, person.id, moving),
      })),
  };
}

/** Appointments with their buffers, and time off, for one person. */
export function busyTimes(salon: DemoSalon, staffId: string, moving?: string): Interval[] {
  const person = salon.team.find(({ id }) => id === staffId);
  const services = new Map(salon.services.map((service) => [service.id, service]));
  return [
    ...salon.appointments
      .filter((item) => item.staffId === staffId && item.id !== moving && isOpen(item))
      .map((item) => {
        const service = services.get(item.serviceId);
        return {
          startsAt: Date.parse(item.startsAt) - (service?.bufferBeforeMin ?? 0) * MINUTE_MS,
          endsAt: Date.parse(item.endsAt) + (service?.bufferAfterMin ?? 0) * MINUTE_MS,
        };
      }),
    ...(person?.timeOff ?? []).map(({ startsAt, endsAt }) => ({
      startsAt: Date.parse(startsAt),
      endsAt: Date.parse(endsAt),
    })),
  ];
}

/** Who takes an appointment at this exact time, or null if nobody can. */
function assign(
  salon: DemoSalon,
  {
    serviceId,
    staffId,
    startsAt,
    moving,
  }: { serviceId: string; staffId: string | null; startsAt: number; moving?: string },
  now: number
): string | null {
  const schedule = demoSchedule(salon, serviceId, moving);
  if (!schedule) return null;
  const { date } = toZoned(startsAt, schedule.timeZone);
  const [day] = findAvailability({ ...schedule, from: date, days: 1, now });
  const free = day.slots.find((slot) => slot.startsAt === startsAt)?.staffIds ?? [];
  if (staffId) return free.includes(staffId) ? staffId : null;

  // Not minding who it is doesn't mean wanting somebody else.
  const current = salon.appointments.find(({ id }) => id === moving)?.staffId;
  if (current && free.includes(current)) return current;

  // Whoever has the least booked that day, so the work is shared out.
  const booked = (id: string) =>
    salon.appointments
      .filter(
        (item) =>
          item.staffId === id &&
          (isOpen(item) || item.status === "completed") &&
          toZoned(Date.parse(item.startsAt), schedule.timeZone).date === date
      )
      .reduce((sum, item) => sum + Date.parse(item.endsAt) - Date.parse(item.startsAt), 0);
  return (
    free
      .map((id) => ({ id, load: booked(id) }))
      .sort((a, b) => a.load - b.load)[0]?.id ?? null
  );
}

function cancellationOf(
  { changes = null }: SalonNow,
  { id, status }: Appointment,
  now: number
): Cancellation | null {
  if (status !== "cancelled") return null;
  const event = historyOf(id, changes, now).findLast(({ toStatus }) => toStatus === "cancelled");
  if (event?.actor === "customer") return "customer";
  return event?.fromStatus === "pending" ? "declined" : "salon";
}

function describe(salon: SalonNow, appointment: Appointment, now: number): Booking {
  const startsAt = Date.parse(appointment.startsAt);
  const deadline = startsAt - salon.business.bookingChangeNoticeMin * MINUTE_MS;
  const service = salon.services.find(({ id }) => id === appointment.serviceId)!;
  const staff = salon.team.find(({ id }) => id === appointment.staffId)!;
  const customer = salon.customers.find(({ id }) => id === appointment.customerId);
  return {
    status: appointment.status,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    price: appointment.price,
    contactName: appointment.contactName ?? customer?.name ?? "",
    service: { id: service.id, name: service.name },
    staff: { id: staff.id, name: staff.name },
    staffRequested: appointment.staffRequested ?? true,
    changeDeadline: new Date(deadline).toISOString(),
    // An unanswered request can be withdrawn at any time; the salon hasn't
    // committed to it yet.
    canChange:
      startsAt > now &&
      (appointment.status === "pending" ||
        (appointment.status === "confirmed" && now <= deadline)),
    cancellation: cancellationOf(salon, appointment, now),
    salon: identity(salon),
  };
}

function findByToken(salon: DemoSalon, token: string, now: number): Appointment | undefined {
  if (!bookingTokenSchema.safeParse(token).success) return undefined;
  const id = appointmentIdFor(token);
  return salon.appointments.find(
    (item) => item.id === id && Date.parse(item.endsAt) > now - LINK_LIFETIME_MS
  );
}

/** Which appointment a link opens, if any. */
export function demoAppointmentId(
  salon: DemoSalon,
  token: string,
  now: number
): string | undefined {
  return findByToken(salon, token, now)?.id;
}

export function demoBooking(salon: SalonNow, token: string, now: number): Booking | null {
  const appointment = findByToken(salon, token, now);
  return appointment ? describe(salon, appointment, now) : null;
}

export function bookInDemo(
  salon: SalonNow,
  input: {
    token: string;
    serviceId: string;
    staffId: string | null;
    startsAt: number;
    price: number;
    contact: BookingContact;
  },
  now: number
): Outcome {
  if (!bookingTokenSchema.safeParse(input.token).success) return { refused: "invalid_link" };
  const existing = demoBooking(salon, input.token, now);
  if (existing) return { existing };

  const service = salon.services.find(({ id }) => id === input.serviceId);
  if (!service || !demoSchedule(salon, input.serviceId)) {
    return { refused: "service_unavailable" };
  }
  if (service.price !== input.price) return { refused: "price_changed" };

  const staff = assign(salon, input, now);
  if (!staff) return { refused: "slot_unavailable" };

  const { name, email, phone, note } = input.contact;
  const customer = salon.customers.find(
    (item) => item.email.toLowerCase() === email.toLowerCase()
  );
  const upcoming = salon.appointments.filter(
    (item) =>
      customer &&
      item.customerId === customer.id &&
      item.source === "online" &&
      isOpen(item) &&
      Date.parse(item.startsAt) > now
  );
  if (upcoming.length >= MAX_UPCOMING) return { refused: "too_many_bookings" };

  return {
    change: {
      type: "book",
      when: now,
      id: appointmentIdFor(input.token),
      by: "customer",
      staff,
      service: service.id,
      startsAt: input.startsAt,
      status: salon.business.bookingAutoConfirm ? "confirmed" : "pending",
      customer: customer?.id ?? null,
      contact: { name, email, phone },
      requested: input.staffId !== null,
      note: note || null,
      overlap: false,
    },
  };
}

/** The booking behind a link, if its holder may still change it. */
function claim(salon: SalonNow, token: string, now: number): Appointment | Refused {
  const appointment = findByToken(salon, token, now);
  if (!appointment) return { refused: "booking_not_found" };
  const { canChange } = describe(salon, appointment, now);
  if (canChange) return appointment;
  const over = !isOpen(appointment) || Date.parse(appointment.startsAt) <= now;
  return { refused: over ? "not_changeable" : "too_late" };
}

export function cancelInDemo(salon: SalonNow, token: string, now: number): Outcome {
  const existing = demoBooking(salon, token, now);
  if (existing?.status === "cancelled") return { existing };

  const appointment = claim(salon, token, now);
  if ("refused" in appointment) return appointment;
  return {
    change: {
      type: "status",
      when: now,
      id: appointment.id,
      by: "customer",
      from: appointment.status,
      to: "cancelled",
    },
  };
}

export function rescheduleInDemo(
  salon: SalonNow,
  input: { token: string; startsAt: number; staffId: string | null },
  now: number
): Outcome {
  const appointment = claim(salon, input.token, now);
  if ("refused" in appointment) return appointment;

  const from = Date.parse(appointment.startsAt);
  if (from === input.startsAt && (!input.staffId || input.staffId === appointment.staffId)) {
    return { existing: describe(salon, appointment, now) };
  }

  const moves = (salon.changes?.list ?? []).filter(
    (change) =>
      change.type === "move" &&
      change.id === appointment.id &&
      change.by === "customer" &&
      change.when > now - DAY_MS
  );
  if (moves.length >= MAX_MOVES_A_DAY) return { refused: "too_many_changes" };

  const staff = assign(
    salon,
    { ...input, serviceId: appointment.serviceId, moving: appointment.id },
    now
  );
  if (!staff) return { refused: "slot_unavailable" };
  return {
    change: {
      type: "move",
      when: now,
      id: appointment.id,
      by: "customer",
      from,
      fromStaff: appointment.staffId,
      startsAt: input.startsAt,
      staff,
      overlap: false,
      requested: input.staffId !== null,
      ...(appointment.status === "confirmed" && !salon.business.bookingAutoConfirm
        ? { reopened: true }
        : {}),
    },
  };
}
