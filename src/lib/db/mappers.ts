import { PREVIEW } from "@/features/account/plans";
import { toBrandColor, toTimeZone } from "@/features/booking/mappers";
import type { BusinessSettings } from "@/features/settings/types";
import { getInitials } from "@/lib/utils";
import type {
  Appointment,
  AppointmentActor,
  AppointmentEvent,
  AppointmentSource,
  AppointmentStatus,
  AppointmentWithRelations,
  Customer,
  CustomerDetails,
  Service,
  ServiceCategory,
  StaffMember,
  StaffRole,
} from "@/types";

/**
 * Maps snake_case database rows to the camelCase domain types the UI was
 * built against. Money crosses this boundary too: the database stores
 * integer cents, the domain uses dollars.
 */

export type BusinessRow = {
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  timezone: string;
  slug: string | null;
  about: string | null;
  brand_color: string;
  online_booking_enabled: boolean;
  booking_interval_min: number;
  booking_min_notice_min: number;
  booking_max_advance_days: number;
  booking_change_notice_min: number;
  booking_auto_confirm: boolean;
  reminder_lead_min: number | null;
  subscriptions: { plan: string; staff_limit: number | null } | null;
  account_closures: { delete_after: string } | null;
};

export function mapBusiness(row: BusinessRow): BusinessSettings {
  return {
    name: row.name,
    email: row.email ?? "",
    phone: row.phone ?? "",
    address: row.address ?? "",
    timeZone: toTimeZone(row.timezone),
    slug: row.slug,
    about: row.about ?? "",
    brandColor: toBrandColor(row.brand_color),
    onlineBookingEnabled: row.online_booking_enabled,
    bookingIntervalMin: row.booking_interval_min,
    bookingMinNoticeMin: row.booking_min_notice_min,
    bookingMaxAdvanceDays: row.booking_max_advance_days,
    bookingChangeNoticeMin: row.booking_change_notice_min,
    bookingAutoConfirm: row.booking_auto_confirm,
    reminderLeadMin: row.reminder_lead_min,
    account: {
      plan: row.subscriptions?.plan ?? PREVIEW,
      staffLimit: row.subscriptions?.staff_limit ?? null,
      deleteAfter: row.account_closures?.delete_after ?? null,
    },
  };
}

export type CustomerRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
};

export type CustomerStatsRow = {
  customer_id: string;
  total_visits: number;
  total_spent_cents: number;
  last_visit: string | null;
  next_visit: string | null;
  no_shows: number;
  /** Over or still to come, but neither cancelled nor missed. */
  first_visit: string | null;
};

/** What a form says about a customer, as columns. Left empty is not known. */
export function customerColumns({
  name,
  email,
  phone,
}: Pick<Customer, "name" | "email" | "phone">): Pick<CustomerRow, "name" | "email" | "phone"> {
  return { name, email: email || null, phone: phone || null };
}

function mapCustomerDetails(row: CustomerRow): CustomerDetails {
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? "",
    phone: row.phone ?? "",
    createdAt: row.created_at,
  };
}

export function mapCustomer(
  row: CustomerRow,
  stats?: CustomerStatsRow
): Customer {
  return {
    ...mapCustomerDetails(row),
    lastVisit: stats?.last_visit ?? null,
    nextVisit: stats?.next_visit ?? null,
    totalVisits: stats?.total_visits ?? 0,
    totalSpent: (stats?.total_spent_cents ?? 0) / 100,
    noShows: stats?.no_shows ?? 0,
  };
}

export type StaffRow = {
  id: string;
  name: string;
  role: StaffRole;
  is_active: boolean;
  online_booking: boolean;
  follows_business_hours: boolean;
  created_at: string;
};

export function mapStaff(row: StaffRow): StaffMember {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    initials: getInitials(row.name),
    isActive: row.is_active,
    onlineBooking: row.online_booking,
    followsBusinessHours: row.follows_business_hours,
    createdAt: row.created_at,
  };
}

export type ServiceRow = {
  id: string;
  name: string;
  category: ServiceCategory;
  duration_min: number;
  price_cents: number;
  description: string | null;
  buffer_before_min: number;
  buffer_after_min: number;
  is_active: boolean;
  online_booking: boolean;
  created_at: string;
};

export function mapService(row: ServiceRow): Service {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    durationMin: row.duration_min,
    price: row.price_cents / 100,
    description: row.description,
    bufferBeforeMin: row.buffer_before_min,
    bufferAfterMin: row.buffer_after_min,
    isActive: row.is_active,
    onlineBooking: row.online_booking,
  };
}

export type AppointmentRow = {
  id: string;
  customer_id: string;
  staff_id: string;
  service_id: string;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  price_cents: number;
  source: AppointmentSource;
  staff_requested: boolean | null;
  contact_name: string | null;
  contact_phone: string | null;
  customer_note: string | null;
  staff_note: string | null;
  buffer_before_min: number;
  buffer_after_min: number;
  overlap_allowed: boolean;
  created_at: string;
};

export type AppointmentJoinedRow = AppointmentRow & {
  customer: CustomerRow;
  staff: StaffRow;
  service: ServiceRow;
};

export function mapAppointment(row: AppointmentRow): Appointment {
  return {
    id: row.id,
    customerId: row.customer_id,
    staffId: row.staff_id,
    serviceId: row.service_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
    price: row.price_cents / 100,
    source: row.source,
    staffRequested: row.staff_requested,
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    customerNote: row.customer_note,
    staffNote: row.staff_note,
    bufferBeforeMin: row.buffer_before_min,
    bufferAfterMin: row.buffer_after_min,
    overlapAllowed: row.overlap_allowed,
    createdAt: row.created_at,
  };
}

export function mapAppointmentWithRelations(
  row: AppointmentJoinedRow
): AppointmentWithRelations {
  return {
    ...mapAppointment(row),
    customer: mapCustomerDetails(row.customer),
    staff: mapStaff(row.staff),
    service: mapService(row.service),
  };
}

export type AppointmentEventRow = {
  id: number;
  kind: AppointmentEvent["kind"];
  actor: AppointmentActor;
  member: { full_name: string | null } | null;
  from_status: AppointmentStatus | null;
  to_status: AppointmentStatus | null;
  from_starts_at: string | null;
  to_starts_at: string | null;
  from_staff_id: string | null;
  to_staff_id: string | null;
  created_at: string;
};

export function mapAppointmentEvent(row: AppointmentEventRow): AppointmentEvent {
  return {
    id: String(row.id),
    kind: row.kind,
    actor: row.actor,
    actorName: row.member?.full_name ?? null,
    createdAt: row.created_at,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    fromStartsAt: row.from_starts_at,
    toStartsAt: row.to_starts_at,
    fromStaffId: row.from_staff_id,
    toStaffId: row.to_staff_id,
  };
}
