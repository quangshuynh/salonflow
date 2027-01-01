import "server-only";

import { cache } from "react";
import { z } from "zod";

import {
  calendarRange,
  dayColumns,
  type CalendarDay,
  type CalendarView,
} from "@/features/appointments/calendar";
import { LONGEST_VISIT_MS, OPEN_STATUSES } from "@/features/appointments/constants";
import { historyOf } from "@/features/demo/changes";
import { getDemo, type Demo } from "@/features/demo/store";
import { getSalonSchedule } from "@/features/scheduling/queries";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { getStaff } from "@/features/staff/queries";
import { getSupabaseEnv } from "@/lib/db/env";
import {
  mapAppointmentEvent,
  mapAppointmentWithRelations,
  type AppointmentEventRow,
  type AppointmentJoinedRow,
  type CustomerStatsRow,
} from "@/lib/db/mappers";
import { pageOf, readAllRows, readPage } from "@/lib/db/rows";
import { customerFilter, matchesCustomer } from "@/lib/db/search";
import { createClient } from "@/lib/db/server";
import { addDays, todayIn, toZoned, zonedToInstant, type LocalDate } from "@/lib/time";
import type {
  Appointment,
  AppointmentEvent,
  AppointmentRequest,
  AppointmentStatus,
  AppointmentWithRelations,
} from "@/types";

const JOINED = "*, customer:customers!inner(*), staff:staff(*), service:services(*)";

/** Joins the demo's lists in memory, as the database does for a real salon. */
function withRelations(demo: Demo, appointments: Appointment[]): AppointmentWithRelations[] {
  const customers = new Map(demo.customers.map((item) => [item.id, item]));
  const staff = new Map(demo.team.map((item) => [item.id, item]));
  const services = new Map(demo.services.map((item) => [item.id, item]));
  return appointments.flatMap((appointment) => {
    const customer = customers.get(appointment.customerId);
    const member = staff.get(appointment.staffId);
    const service = services.get(appointment.serviceId);
    return customer && member && service
      ? [{ ...appointment, customer, staff: member, service }]
      : [];
  });
}

/** Everything starting from `from` up to, not including, `to`; earliest first. */
export const getAppointmentsBetween = cache(async function getAppointmentsBetween(
  from: number,
  to: number
): Promise<AppointmentWithRelations[]> {
  const start = new Date(from).toISOString();
  const end = new Date(to).toISOString();

  if (!getSupabaseEnv()) {
    const demo = await getDemo();
    return withRelations(
      demo,
      demo.appointments.filter(({ startsAt }) => startsAt >= start && startsAt < end)
    );
  }

  const supabase = await createClient();
  const rows = await readAllRows<AppointmentJoinedRow>((first, last) =>
    supabase
      .from("appointments")
      .select(JOINED, { count: "exact" })
      .gte("starts_at", start)
      .lt("starts_at", end)
      .order("starts_at")
      .order("id")
      .range(first, last)
  );
  return rows.map(mapAppointmentWithRelations);
});

/** Whether the salon's records go back further than this. */
export async function hasAppointmentsBefore(instant: number): Promise<boolean> {
  const start = new Date(instant).toISOString();
  if (!getSupabaseEnv()) {
    return (await getDemo()).appointments.some(({ startsAt }) => startsAt < start);
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("appointments")
    .select("id")
    .lt("starts_at", start)
    .limit(1);
  if (error) throw error;
  return data.length > 0;
}

/** One appointment, or null if there isn't one the caller may see. */
export async function getAppointment(id: string): Promise<AppointmentWithRelations | null> {
  if (!getSupabaseEnv()) {
    const demo = await getDemo();
    return withRelations(demo, demo.appointments.filter((item) => item.id === id))[0] ?? null;
  }

  // An address can hold anything, and the database would call it an error.
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("appointments")
    .select(JOINED)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? mapAppointmentWithRelations(data as AppointmentJoinedRow) : null;
}

/**
 * Everything that takes up time on `days` dates of the salon's own calendar,
 * starting with `date`: also what began the night before and runs on.
 */
async function getAppointmentsOver(
  date: LocalDate,
  days: number
): Promise<AppointmentWithRelations[]> {
  const { timeZone } = await getBusinessSettings();
  const start = zonedToInstant(date, 0, timeZone);
  const end = zonedToInstant(addDays(date, days), 0, timeZone);
  const found = await getAppointmentsBetween(start - LONGEST_VISIT_MS, end);
  return found.filter(({ endsAt }) => Date.parse(endsAt) > start);
}

/** Everything that starts on a date of the salon's own calendar. */
export async function getAppointmentsOn(date: LocalDate): Promise<AppointmentWithRelations[]> {
  const { timeZone } = await getBusinessSettings();
  const start = zonedToInstant(date, 0, timeZone);
  const found = await getAppointmentsOver(date, 1);
  return found.filter(({ startsAt }) => Date.parse(startsAt) >= start);
}

export type Calendar = {
  /** The date it is opened on, and today where the salon is. */
  date: LocalDate;
  today: LocalDate;
  days: (CalendarDay & { date: LocalDate })[];
};

/** A day or a week of the salon, laid out by person. */
export async function getCalendar({
  date: asked,
  view,
  staffId,
  appointmentId,
}: {
  /** Without one: the day of `appointmentId`, or else today. */
  date: LocalDate | null;
  view: CalendarView;
  /** Only this person's column. */
  staffId: string | null;
  appointmentId?: string;
}): Promise<Calendar> {
  const [{ timeZone }, now, linked] = await Promise.all([
    getBusinessSettings(),
    getNow(),
    !asked && appointmentId ? getAppointment(appointmentId) : null,
  ]);
  const today = todayIn(timeZone, now);
  const date = asked ?? (linked ? toZoned(Date.parse(linked.startsAt), timeZone).date : today);
  const { from, days } = calendarRange(date, view);

  const [appointments, schedule, team] = await Promise.all([
    getAppointmentsOver(from, days),
    getSalonSchedule(
      zonedToInstant(from, 0, timeZone),
      zonedToInstant(addDays(from, days), 0, timeZone)
    ),
    getStaff(),
  ]);
  const shown = staffId ? team.filter(({ id }) => id === staffId) : team;
  return {
    date,
    today,
    days: Array.from({ length: days }, (_, index) => {
      const day = addDays(from, index);
      return {
        date: day,
        ...dayColumns({ date: day, timeZone, team: shown, schedule, appointments }),
      };
    }),
  };
}

export async function getTodaysAppointments(): Promise<AppointmentWithRelations[]> {
  const [{ timeZone }, now] = await Promise.all([getBusinessSettings(), getNow()]);
  return getAppointmentsOn(todayIn(timeZone, now));
}

/** Requests made online that nobody has answered yet, soonest first. */
export async function getOpenRequests(): Promise<AppointmentRequest[]> {
  if (!getSupabaseEnv()) {
    const demo = await getDemo();
    const now = new Date(demo.now).toISOString();
    // They are in order, so the first one found is the earliest.
    const firstVisitOf = (id: string) =>
      demo.appointments.find(
        ({ customerId, status }) =>
          customerId === id && status !== "cancelled" && status !== "no-show"
      );
    return withRelations(
      demo,
      demo.appointments.filter(({ status, startsAt }) => status === "pending" && startsAt > now)
    ).map((request) => ({
      ...request,
      isFirstVisit: firstVisitOf(request.customerId)?.id === request.id,
    }));
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("appointments")
    .select(JOINED)
    .eq("status", "pending")
    .gte("starts_at", new Date().toISOString())
    .order("starts_at")
    .limit(100);
  if (error) throw error;
  const requests = (data as AppointmentJoinedRow[]).map(mapAppointmentWithRelations);
  if (requests.length === 0) return [];

  const { data: stats, error: statsError } = await supabase
    .from("customer_stats")
    .select("customer_id, first_visit")
    .in("customer_id", [...new Set(requests.map(({ customerId }) => customerId))]);
  if (statsError) throw statsError;
  const firstVisits = new Map(
    (stats as Pick<CustomerStatsRow, "customer_id" | "first_visit">[]).map(
      ({ customer_id, first_visit }) => [customer_id, Date.parse(first_visit ?? "")]
    )
  );
  return requests.map((request) => ({
    ...request,
    isFirstVisit: firstVisits.get(request.customerId) === Date.parse(request.startsAt),
  }));
}

export type AppointmentSearch = {
  when: "upcoming" | "past";
  /** "open": still to happen, or to be marked with how it went. */
  status: AppointmentStatus | "open" | null;
  staffId: string | null;
  /** Part of a customer's name, email, or phone number. */
  text: string;
  /** From 1. */
  page: number;
};

export type AppointmentPage = {
  appointments: AppointmentWithRelations[];
  total: number;
  /** The page this is: the last one, if that comes before the one asked for. */
  page: number;
  pageSize: number;
};

const PAGE_SIZE = 25;

/** One page of the appointment list, soonest first, or latest first for the past. */
export async function searchAppointments(
  search: AppointmentSearch
): Promise<AppointmentPage> {
  const [{ timeZone }, now] = await Promise.all([getBusinessSettings(), getNow()]);
  // Today counts as upcoming until it is over, finished appointments included.
  const today = new Date(zonedToInstant(todayIn(timeZone, now), 0, timeZone)).toISOString();
  const upcoming = search.when === "upcoming";
  const statuses = search.status === "open" ? OPEN_STATUSES : search.status && [search.status];

  if (!getSupabaseEnv()) {
    const demo = await getDemo();
    const found = withRelations(
      demo,
      demo.appointments.filter(
        ({ startsAt, status, staffId }) =>
          (upcoming ? startsAt >= today : startsAt < today) &&
          (!statuses || statuses.includes(status)) &&
          (!search.staffId || staffId === search.staffId)
      )
    ).filter(({ customer }) => matchesCustomer(search.text, customer));
    if (!upcoming) found.reverse();
    const { rows, total, page } = pageOf(found, search.page, PAGE_SIZE);
    return { appointments: rows, total, page, pageSize: PAGE_SIZE };
  }

  const supabase = await createClient();
  const customer = customerFilter(search.text);
  const { rows, total, page } = await readPage<AppointmentJoinedRow>(
    search.page,
    PAGE_SIZE,
    (first, last) => {
      let query = supabase.from("appointments").select(JOINED, { count: "exact" });
      query = upcoming ? query.gte("starts_at", today) : query.lt("starts_at", today);
      if (statuses) query = query.in("status", statuses);
      if (search.staffId) query = query.eq("staff_id", search.staffId);
      if (customer) query = query.or(customer, { referencedTable: "customer" });
      return query.order("starts_at", { ascending: upcoming }).order("id").range(first, last);
    }
  );
  return {
    appointments: rows.map(mapAppointmentWithRelations),
    total,
    page,
    pageSize: PAGE_SIZE,
  };
}

/** Every appointment one customer has made, latest first. */
export async function getCustomerAppointments(
  customerId: string
): Promise<AppointmentWithRelations[]> {
  if (!getSupabaseEnv()) {
    const demo = await getDemo();
    return withRelations(
      demo,
      demo.appointments.filter((item) => item.customerId === customerId)
    ).reverse();
  }

  const supabase = await createClient();
  const rows = await readAllRows<AppointmentJoinedRow>((first, last) =>
    supabase
      .from("appointments")
      .select(JOINED, { count: "exact" })
      .eq("customer_id", customerId)
      .order("starts_at", { ascending: false })
      .order("id")
      .range(first, last)
  );
  return rows.map(mapAppointmentWithRelations);
}

/** What has happened to an appointment, oldest first. */
export async function getAppointmentHistory(
  appointmentId: string
): Promise<AppointmentEvent[]> {
  if (!getSupabaseEnv()) {
    const { changes, now } = await getDemo();
    return historyOf(appointmentId, changes, now);
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("appointment_events")
    .select("*, member:profiles(full_name)")
    .eq("appointment_id", appointmentId)
    .order("id")
    .limit(200);
  if (error) throw error;
  return (data as AppointmentEventRow[]).map(mapAppointmentEvent);
}
