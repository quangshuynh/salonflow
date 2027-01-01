import type {
  AppointmentJoinedRow,
  BusinessRow,
  CustomerRow,
  ServiceRow,
  StaffRow,
} from "@/lib/db/mappers";

/** Database rows for tests to vary, for one salon in Los Angeles. */

export const IDS = {
  business: "11111111-1111-4111-8111-111111111111",
  otherBusiness: "22222222-2222-4222-8222-222222222222",
  customer: "c1111111-1111-4111-8111-111111111111",
  staff: "d1111111-1111-4111-8111-111111111111",
  service: "e1111111-1111-4111-8111-111111111111",
  appointment: "a1111111-1111-4111-8111-111111111111",
};

export function businessRow(details: Partial<BusinessRow> = {}): BusinessRow {
  return {
    name: "Glow Studio",
    email: "hello@glow.example.com",
    phone: "555-0100",
    address: "123 Main St",
    timezone: "America/Los_Angeles",
    slug: "glow-studio",
    about: null,
    brand_color: "emerald",
    online_booking_enabled: true,
    booking_interval_min: 15,
    booking_min_notice_min: 120,
    booking_max_advance_days: 60,
    booking_change_notice_min: 1440,
    booking_auto_confirm: true,
    reminder_lead_min: 1440,
    subscriptions: { plan: "preview", staff_limit: null },
    account_closures: null,
    ...details,
  };
}

export function customerRow(details: Partial<CustomerRow> = {}): CustomerRow {
  return {
    id: IDS.customer,
    name: "Alice Anders",
    email: null,
    phone: null,
    created_at: "2026-01-01T00:00:00+00:00",
    ...details,
  };
}

export function staffRow(details: Partial<StaffRow> = {}): StaffRow {
  return {
    id: IDS.staff,
    name: "Stylist A",
    role: "stylist",
    is_active: true,
    online_booking: true,
    follows_business_hours: true,
    created_at: "2026-01-01T00:00:00+00:00",
    ...details,
  };
}

export function serviceRow(details: Partial<ServiceRow> = {}): ServiceRow {
  return {
    id: IDS.service,
    name: "Cut",
    category: "hair",
    duration_min: 45,
    price_cents: 5500,
    description: null,
    buffer_before_min: 0,
    buffer_after_min: 0,
    is_active: true,
    online_booking: true,
    created_at: "2026-01-01T00:00:00+00:00",
    ...details,
  };
}

export function appointmentRow(
  details: Partial<AppointmentJoinedRow> = {}
): AppointmentJoinedRow {
  return {
    id: IDS.appointment,
    customer_id: IDS.customer,
    staff_id: IDS.staff,
    service_id: IDS.service,
    starts_at: "2026-06-18T17:00:00+00:00",
    ends_at: "2026-06-18T17:45:00+00:00",
    status: "confirmed",
    price_cents: 5500,
    source: "staff",
    staff_requested: null,
    contact_name: null,
    contact_phone: null,
    customer_note: null,
    staff_note: null,
    buffer_before_min: 0,
    buffer_after_min: 0,
    overlap_allowed: false,
    created_at: "2026-06-01T00:00:00+00:00",
    customer: customerRow(),
    staff: staffRow(),
    service: serviceRow(),
    ...details,
  };
}
