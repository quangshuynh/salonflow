import {
  BRAND_COLORS,
  type Booking,
  type BrandColor,
  type Cancellation,
  type SalonIdentity,
  type SalonPage,
} from "@/features/booking/types";
import type {
  AvailabilityQuery,
  Closure,
  DayWindow,
} from "@/features/scheduling/types";
import { isValidTimeZone, toZoned, type LocalDate } from "@/lib/time";
import type { AppointmentStatus, ServiceCategory, StaffRole } from "@/types";

/**
 * Maps what the public booking functions return (migration 0007) to the types
 * the pages use.
 */

export type WindowRow = { weekday: number; starts_min: number; ends_min: number };
export type ClosureRow = { starts_on: string; ends_on: string; reason: string | null };

export type SalonIdentityRow = {
  slug: string;
  name: string;
  brand_color: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  timezone: string;
  accepting_bookings: boolean;
  change_notice_min: number;
  max_advance_days: number;
};

export type SalonPageRow = SalonIdentityRow & {
  about: string | null;
  auto_confirm: boolean;
  hours: WindowRow[];
  closures: ClosureRow[];
  services: {
    id: string;
    name: string;
    category: ServiceCategory;
    description: string | null;
    duration_min: number;
    price_cents: number;
  }[];
  staff: { id: string; name: string; role: StaffRole; service_ids: string[] }[];
};

export type BookingRow = {
  status: AppointmentStatus;
  starts_at: string;
  ends_at: string;
  price_cents: number;
  contact_name: string;
  staff_requested: boolean;
  change_deadline: string;
  can_change: boolean;
  cancellation: Cancellation | null;
  service: { id: string; name: string };
  staff: { id: string; name: string };
  salon: SalonIdentityRow;
};

export type BookingScheduleRow = {
  timezone: string;
  /** When the database takes it to be noon there, on each day it answers for. */
  noons: string[];
  interval_min: number;
  min_notice_min: number;
  max_advance_days: number;
  service: {
    duration_min: number;
    buffer_before_min: number;
    buffer_after_min: number;
  };
  closures: ClosureRow[];
  staff: {
    id: string;
    hours: WindowRow[];
    breaks: WindowRow[];
    /** Start and end of each stretch that can't be booked. */
    busy: [string, string][];
  }[];
};

export function mapWindow(row: WindowRow): DayWindow {
  return { weekday: row.weekday, startsMin: row.starts_min, endsMin: row.ends_min };
}

export function mapClosure(row: ClosureRow): Closure {
  return { startsOn: row.starts_on, endsOn: row.ends_on, reason: row.reason };
}

/** A colour the app doesn't know falls back to its own. */
export function toBrandColor(value: string): BrandColor {
  return BRAND_COLORS.find((color) => color === value) ?? "emerald";
}

/**
 * PostgreSQL and the JavaScript runtime each ship their own time zone
 * database. Should they ever disagree about a name, show UTC times instead of
 * failing the whole page.
 */
export function toTimeZone(value: string): string {
  return isValidTimeZone(value) ? value : "UTC";
}

function mapIdentity(row: SalonIdentityRow): SalonIdentity {
  return {
    slug: row.slug,
    name: row.name,
    brandColor: toBrandColor(row.brand_color),
    email: row.email,
    phone: row.phone,
    address: row.address,
    timeZone: toTimeZone(row.timezone),
    acceptingBookings: row.accepting_bookings,
    changeNoticeMin: row.change_notice_min,
    maxAdvanceDays: row.max_advance_days,
  };
}

export function mapSalonPage(row: SalonPageRow): SalonPage {
  return {
    ...mapIdentity(row),
    about: row.about,
    autoConfirm: row.auto_confirm,
    hours: row.hours.map(mapWindow),
    closures: row.closures.map(mapClosure),
    services: row.services.map((service) => ({
      id: service.id,
      name: service.name,
      category: service.category,
      description: service.description,
      durationMin: service.duration_min,
      price: service.price_cents / 100,
    })),
    staff: row.staff.map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role,
      serviceIds: member.service_ids,
    })),
  };
}

export function mapBooking(row: BookingRow): Booking {
  return {
    status: row.status,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    price: row.price_cents / 100,
    contactName: row.contact_name,
    service: row.service,
    staff: row.staff,
    staffRequested: row.staff_requested,
    changeDeadline: row.change_deadline,
    canChange: row.can_change,
    cancellation: row.cancellation,
    salon: mapIdentity(row.salon),
  };
}

/**
 * The database and the app each know the world's clock rules from a copy of
 * their own, and governments change them. Until both copies have caught up, a
 * time the app offers would be an hour off from the one that gets booked.
 *
 * Returns the days on which both read the clock the same way, and those on
 * which they don't.
 */
export function compareClocks({ timezone, noons }: BookingScheduleRow): {
  agreed: Set<LocalDate>;
  disputed: LocalDate[];
} {
  const timeZone = toTimeZone(timezone);
  const days = noons.map((noon) => toZoned(Date.parse(noon), timeZone));
  return {
    agreed: new Set(days.filter(({ minutes }) => minutes === 720).map(({ date }) => date)),
    disputed: days.filter(({ minutes }) => minutes !== 720).map(({ date }) => date),
  };
}

export function mapSchedule(
  row: BookingScheduleRow
): Omit<AvailabilityQuery, "from" | "days" | "now"> {
  return {
    timeZone: toTimeZone(row.timezone),
    service: {
      durationMin: row.service.duration_min,
      bufferBeforeMin: row.service.buffer_before_min,
      bufferAfterMin: row.service.buffer_after_min,
    },
    rules: {
      intervalMin: row.interval_min,
      minNoticeMin: row.min_notice_min,
      maxAdvanceDays: row.max_advance_days,
    },
    closures: row.closures.map(mapClosure),
    staff: row.staff.map((member) => ({
      staffId: member.id,
      hours: member.hours.map(mapWindow),
      breaks: member.breaks.map(mapWindow),
      busy: member.busy.map(([startsAt, endsAt]) => ({
        startsAt: Date.parse(startsAt),
        endsAt: Date.parse(endsAt),
      })),
    })),
  };
}
