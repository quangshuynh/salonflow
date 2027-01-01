import type { AppointmentWithRelations, Customer, Service, StaffMember } from "@/types";

/** Ordinary records for tests to vary. */

export function service(details: Partial<Service> = {}): Service {
  return {
    id: "service-1",
    name: "Haircut",
    category: "hair",
    durationMin: 60,
    price: 50,
    description: null,
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    isActive: true,
    onlineBooking: true,
    ...details,
  };
}

export function staffMember(details: Partial<StaffMember> = {}): StaffMember {
  return {
    id: "staff-1",
    name: "Jordan Kim",
    role: "stylist",
    initials: "JK",
    isActive: true,
    onlineBooking: true,
    followsBusinessHours: true,
    createdAt: "2026-01-01T12:00:00.000Z",
    ...details,
  };
}

export function customer(details: Partial<Customer> = {}): Customer {
  return {
    id: "customer-1",
    name: "Avery Lee",
    email: "avery@example.com",
    phone: "555-0100",
    createdAt: "2026-01-01T12:00:00.000Z",
    lastVisit: null,
    nextVisit: null,
    totalVisits: 0,
    totalSpent: 0,
    noShows: 0,
    ...details,
  };
}

let count = 0;

export function appointment(
  details: Partial<AppointmentWithRelations> = {}
): AppointmentWithRelations {
  const who = details.customer ?? customer();
  const by = details.staff ?? staffMember();
  const what = details.service ?? service();
  return {
    id: `appointment-${(count += 1)}`,
    customerId: who.id,
    staffId: by.id,
    serviceId: what.id,
    startsAt: "2026-06-15T17:00:00.000Z",
    endsAt: "2026-06-15T18:00:00.000Z",
    status: "confirmed",
    price: what.price,
    source: "staff",
    staffRequested: null,
    contactName: null,
    contactPhone: null,
    customerNote: null,
    staffNote: null,
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    overlapAllowed: false,
    createdAt: "2026-06-01T17:00:00.000Z",
    customer: who,
    staff: by,
    service: what,
    ...details,
  };
}
