import type { Closure, DayStatus, DayWindow } from "@/features/scheduling/types";
import type { LocalDate } from "@/lib/time";
import type { AppointmentStatus, ServiceCategory, StaffRole } from "@/types";

/** Accents a salon can choose for its public page. */
export const BRAND_COLORS = ["emerald", "rose", "violet", "sky", "amber", "slate"] as const;
export type BrandColor = (typeof BRAND_COLORS)[number];

/** How customers recognise and reach a salon. */
export type SalonIdentity = {
  slug: string;
  name: string;
  brandColor: BrandColor;
  email: string | null;
  phone: string | null;
  address: string | null;
  timeZone: string;
  /** False while online booking is paused. */
  acceptingBookings: boolean;
  /** How long before an appointment it can still be changed online. */
  changeNoticeMin: number;
  /** How far ahead bookings are taken, in days. */
  maxAdvanceDays: number;
};

export type BookableService = {
  id: string;
  name: string;
  category: ServiceCategory;
  description: string | null;
  durationMin: number;
  price: number;
};

export type BookableStaff = {
  id: string;
  name: string;
  role: StaffRole;
  serviceIds: string[];
};

/** Everything a salon's public page shows. */
export type SalonPage = SalonIdentity & {
  about: string | null;
  /** False when the salon answers each request itself. */
  autoConfirm: boolean;
  hours: DayWindow[];
  closures: Closure[];
  services: BookableService[];
  staff: BookableStaff[];
};

/** By whoever has the link, by the salon, or by the salon saying no to a request. */
export type Cancellation = "customer" | "salon" | "declined";

/** One booking, as the person who made it sees it. */
export type Booking = {
  status: AppointmentStatus;
  startsAt: string;
  endsAt: string;
  price: number;
  contactName: string;
  service: { id: string; name: string };
  staff: { id: string; name: string };
  /** Whether they asked for this person or would have taken anyone. */
  staffRequested: boolean;
  /** The last moment it can be changed online. */
  changeDeadline: string;
  canChange: boolean;
  /** How it came to be cancelled, or null if it isn't. */
  cancellation: Cancellation | null;
  salon: SalonIdentity;
};

/** What the calendar step needs to know about one day. */
export type BookableDay = {
  date: LocalDate;
  status: DayStatus;
  /** Why the salon is closed, when it said. */
  reason: string | null;
  /** Start times on offer, as instants. */
  times: string[];
};

export type Availability = {
  days: BookableDay[];
  /** The first date with an opening after these days, when they have none. */
  nextOpening: LocalDate | null;
};
