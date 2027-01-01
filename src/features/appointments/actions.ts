"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  findFreeTimes,
  findTimeWarning,
  type TimeWarning,
} from "@/features/appointments/conflicts";
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_STATUS_TRANSITIONS,
  isOpenStatus,
  OUTCOMES,
} from "@/features/appointments/constants";
import { isAsSeen, stillRequested, timingOf } from "@/features/appointments/helpers";
import { getAppointment, getAppointmentHistory } from "@/features/appointments/queries";
import type { DemoChange } from "@/features/demo/changes";
import { DEMO_FULL, getDemo, recordDemoChange } from "@/features/demo/store";
import type { StaffTimeProblem } from "@/features/scheduling/types";
import { getServices } from "@/features/services/queries";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { getStaff, getStaffServices } from "@/features/staff/queries";
import { getBusinessId } from "@/lib/db/context";
import { getSupabaseEnv } from "@/lib/db/env";
import { customerColumns } from "@/lib/db/mappers";
import { createClient } from "@/lib/db/server";
import { formatDay } from "@/lib/format";
import { logFailure } from "@/lib/log";
import {
  clockToMinutes,
  dayClock,
  isLocalDate,
  MINUTE_MS,
  todayIn,
  toZoned,
  type LocalDate,
} from "@/lib/time";
import {
  appointmentSchema,
  moveSchema,
  staffNoteSchema,
  statusChangeSchema,
  type AppointmentFormValues,
  type MoveValues,
  type StatusChange,
} from "@/lib/validations/appointment";
import type { AppointmentEvent, AppointmentStatus, AppointmentWithRelations } from "@/types";

export type ActionResult = { error?: string };

export type AppointmentResult = ActionResult & {
  appointmentId?: string;
  /** What is in the way. Send `problems` back as `accepted` to go ahead. */
  warning?: TimeWarning;
  /** It isn't what they were looking at any more, which `error` says too. */
  changed?: true;
  /** Already on file, so a retry should name them instead of adding them. */
  customer?: { id: string; name: string };
};

/**
 * Messages returned to the browser. Raw database errors stay on the server:
 * they name tables, constraints, and policies, and tell the user nothing
 * they can act on. The tenant boundary itself is enforced in PostgreSQL —
 * RLS for the appointment row, composite foreign keys (0003) for what it
 * references — and these only translate its answers.
 */
/** Same answer whether the row never existed or belongs to another tenant. */
const NOT_FOUND = "Appointment not found.";
const CHECK_FORM = "Check the form for errors.";
const CHANGED =
  "This appointment has changed since you opened it. Check how it stands now.";
/** 23503: a referenced row is outside the caller's business, or gone. */
const REFERENCE_UNAVAILABLE =
  "The selected customer, staff member, or service is no longer available. Refresh and try again.";
const NO_BUSINESS =
  "Your account isn't linked to a business. Sign in again or finish onboarding.";
const BOOKING_FAILED = "Couldn't book the appointment. Try again.";
const UPDATE_FAILED = "Couldn't update the appointment. Try again.";
const PAST = "That date has passed. Pick today or a later date.";
const SKIPPED =
  "The clocks go forward that day, so that time doesn't happen. Pick one an hour later.";
const hasLeft = (name: string) => `${name} no longer works here, so they can't be booked.`;

/** PostgreSQL error codes worth telling apart. */
const FOREIGN_KEY = "23503";
const OVERLAP = "23P01";
const WRONG_TRANSITION = "23514";

const id = z.uuid();

/** Every page that shows appointments, or numbers added up from them. */
function refresh() {
  for (const route of ["/calendar", "/appointments", "/dashboard", "/reports", "/customers"]) {
    revalidatePath(route);
  }
  revalidatePath("/customers/[id]", "page");
}

/** A date and time on the salon's clock as an instant, or why it isn't one. */
async function readStart(
  date: string,
  time: string
): Promise<{ startsAt: number } | { error: string }> {
  const [{ timeZone }, now] = await Promise.all([getBusinessSettings(), getNow()]);
  // Earlier today is fine: that is a walk-in being written down.
  if (date < todayIn(timeZone, now)) return { error: PAST };
  const clock = dayClock(date, timeZone);
  const minute = clockToMinutes(time);
  return clock.exists(minute) ? { startsAt: clock.toInstant(minute) } : { error: SKIPPED };
}

/** The warning, unless everything in it has already been accepted. */
function unaccepted(
  warning: TimeWarning | null,
  accepted: StaffTimeProblem[] = []
): TimeWarning | null {
  return warning?.problems.every((problem) => accepted.includes(problem)) ? null : warning;
}

/**
 * Whether it goes over somebody else's on purpose. Having accepted that is
 * enough: the database may be who found them, where the check here did not.
 */
function goesOver(warning: TimeWarning | null, accepted: StaffTimeProblem[] = []): boolean {
  return [...(warning?.problems ?? []), ...accepted].includes("busy");
}

/** They were deciding about something else, so show them what it is now. */
function changed(): AppointmentResult {
  refresh();
  return { changed: true, error: CHANGED };
}

/** Somebody else got there between the check and the write. */
function justTaken(name: string): AppointmentResult {
  return {
    warning: { problems: ["busy"], message: `${name} was just booked for that time.` },
  };
}

async function saveInDemo(change: DemoChange): Promise<AppointmentResult> {
  if (!(await recordDemoChange(change))) return { error: DEMO_FULL };
  refresh();
  return { appointmentId: change.id };
}

export async function createAppointment(
  values: AppointmentFormValues
): Promise<AppointmentResult> {
  const parsed = appointmentSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };
  const { customerId, serviceId, staffId, newCustomer, date, time, accepted } = parsed.data;
  const note = parsed.data.note || null;
  const live = getSupabaseEnv() !== null;
  // The form schema also accepts the demo's ids.
  if (live && ![serviceId, staffId, customerId || serviceId].every((x) => id.safeParse(x).success)) {
    return { error: CHECK_FORM };
  }

  try {
    const [start, services, team] = await Promise.all([
      readStart(date, time),
      getServices(),
      getStaff(),
    ]);
    // RLS hides another tenant's service, so it reads exactly like one that
    // was deleted.
    const service = services.find((item) => item.id === serviceId);
    const member = team.find((item) => item.id === staffId);
    if (!service) return { error: "Selected service no longer exists." };
    if (!service.isActive) return { error: `${service.name} is no longer on the menu.` };
    if (!member) return { error: REFERENCE_UNAVAILABLE };
    if (!member.isActive) return { error: hasLeft(member.name) };
    if ("error" in start) return start;

    const found = await findTimeWarning({ member, service, startsAt: start.startsAt });
    const warning = unaccepted(found, accepted);
    if (warning) return { warning };
    const overlap = goesOver(found, accepted);

    if (!live) {
      const { customers, now } = await getDemo();
      if (customerId && !customers.some((item) => item.id === customerId)) {
        return { error: REFERENCE_UNAVAILABLE };
      }
      return saveInDemo({
        type: "book",
        when: now,
        id: `apt-${randomBytes(9).toString("base64url")}`,
        by: "staff",
        staff: staffId,
        service: serviceId,
        startsAt: start.startsAt,
        status: "confirmed",
        customer: customerId || null,
        contact: newCustomer ?? null,
        requested: null,
        note,
        overlap,
      });
    }

    // The tenant comes from the caller's own profile, never from the request.
    let businessId: string;
    try {
      businessId = await getBusinessId();
    } catch (error) {
      logFailure("appointments", "tenant resolution", error);
      return { error: NO_BUSINESS };
    }

    let customer: { id: string; name: string } | undefined;
    if (!customerId && newCustomer) {
      const added = await addCustomer(businessId, newCustomer);
      if (added.existing) {
        return {
          customer: added.customer,
          error: `${added.customer.name} already uses that email address, so they're selected instead. Check it's the right person, then book again.`,
        };
      }
      customer = added.customer;
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("appointments")
      .insert({
        business_id: businessId,
        customer_id: customer?.id ?? customerId,
        staff_id: staffId,
        service_id: serviceId,
        starts_at: new Date(start.startsAt).toISOString(),
        // Derived from the service's duration; the client is never trusted with it.
        ends_at: new Date(start.startsAt + service.durationMin * MINUTE_MS).toISOString(),
        status: "confirmed",
        overlap_allowed: overlap,
        staff_note: note,
      })
      .select("id")
      .maybeSingle();
    if (error?.code === OVERLAP) return { ...justTaken(member.name), customer };
    if (error) {
      logFailure("appointments", "insert", error);
      const message = error.code === FOREIGN_KEY ? REFERENCE_UNAVAILABLE : BOOKING_FAILED;
      return { error: message, ...(customer && { customer }) };
    }
    refresh();
    return { appointmentId: (data as { id: string } | null)?.id };
  } catch (error) {
    logFailure("appointments", "create", error);
    return { error: BOOKING_FAILED };
  }
}

/** Adds somebody new, unless their email address says they aren't. */
async function addCustomer(
  businessId: string,
  contact: { name: string; email: string; phone: string }
): Promise<{ customer: { id: string; name: string }; existing: boolean }> {
  const supabase = await createClient();
  if (contact.email) {
    const { data, error } = await supabase
      .from("customers")
      .select("id, name")
      .ilike("email", contact.email.replace(/[\\%_]/g, "\\$&"))
      .order("created_at")
      .limit(1);
    if (error) throw error;
    const [known] = (data ?? []) as { id: string; name: string }[];
    if (known) return { customer: known, existing: true };
  }

  const { data, error } = await supabase
    .from("customers")
    .insert({ business_id: businessId, ...customerColumns(contact) })
    .select("id")
    .single();
  if (error) throw error;
  return { customer: { id: (data as { id: string }).id, name: contact.name }, existing: false };
}

/** Gives an appointment a new time, a new person, or both. */
export async function moveAppointment(values: MoveValues): Promise<AppointmentResult> {
  const parsed = moveSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };
  const { appointmentId, staffId, date, time, seen, accepted } = parsed.data;
  const live = getSupabaseEnv() !== null;
  if (live && ![appointmentId, staffId].every((x) => id.safeParse(x).success)) {
    return { error: CHECK_FORM };
  }

  try {
    const [current, team] = await Promise.all([getAppointment(appointmentId), getStaff()]);
    if (!current) return { error: NOT_FOUND };
    const start = await readStart(date, time);
    if ("error" in start) return start;
    const { startsAt } = start;
    const from = Date.parse(current.startsAt);
    // Nothing to do, or done already and the answer got lost.
    if (startsAt === from && staffId === current.staffId) return { appointmentId };
    if (!isAsSeen(current, seen)) return changed();
    if (!isOpenStatus(current.status)) {
      const label = APPOINTMENT_STATUS_LABELS[current.status].toLowerCase();
      return { error: `This appointment is ${label}, so it can't be moved.` };
    }
    const member = team.find((item) => item.id === staffId);
    if (!member) return { error: REFERENCE_UNAVAILABLE };
    if (!member.isActive && staffId !== current.staffId) return { error: hasLeft(member.name) };

    const timing = timingOf(current);
    const found = await findTimeWarning({
      member,
      service: timing,
      startsAt,
      moving: appointmentId,
    });
    const warning = unaccepted(found, accepted);
    if (warning) return { warning };
    const overlap = goesOver(found, accepted);

    if (!live) {
      return saveInDemo({
        type: "move",
        when: await getNow(),
        id: appointmentId,
        by: "staff",
        from,
        fromStaff: current.staffId,
        startsAt,
        staff: staffId,
        overlap,
      });
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("appointments")
      .update({
        staff_id: staffId,
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(startsAt + timing.durationMin * MINUTE_MS).toISOString(),
        overlap_allowed: overlap,
        staff_requested: stillRequested(current, staffId),
      })
      .eq("id", appointmentId)
      // Only from where it was checked, so a change in between isn't undone.
      .eq("starts_at", current.startsAt)
      .eq("staff_id", current.staffId)
      .in("status", ["pending", "confirmed"])
      .select("id")
      .maybeSingle();
    if (error?.code === OVERLAP) return justTaken(member.name);
    if (error) {
      logFailure("appointments", "move", error);
      return { error: error.code === FOREIGN_KEY ? REFERENCE_UNAVAILABLE : UPDATE_FAILED };
    }
    if (!data) return changed();
    refresh();
    return { appointmentId };
  } catch (error) {
    logFailure("appointments", "move", error);
    return { error: UPDATE_FAILED };
  }
}

/** Why staff can't give an appointment this status, if they can't. */
async function statusProblem(
  current: { status: AppointmentStatus; startsAt: string },
  next: AppointmentStatus
): Promise<string | null> {
  if (!APPOINTMENT_STATUS_TRANSITIONS[current.status].includes(next)) {
    return `Can't change this appointment from ${APPOINTMENT_STATUS_LABELS[current.status].toLowerCase()} to ${APPOINTMENT_STATUS_LABELS[next].toLowerCase()}.`;
  }
  if (OUTCOMES.includes(next)) {
    const [{ timeZone }, now] = await Promise.all([getBusinessSettings(), getNow()]);
    const { date } = toZoned(Date.parse(current.startsAt), timeZone);
    if (date > todayIn(timeZone, now)) {
      return `This appointment isn't until ${formatDay(date, "long")}, so it's too early for that.`;
    }
  }
  return null;
}

/** Settles an appointment, or puts one back that was settled by mistake. */
export async function updateAppointmentStatus(
  values: StatusChange
): Promise<AppointmentResult> {
  const parsed = statusChangeSchema.safeParse(values);
  const live = getSupabaseEnv() !== null;
  if (!parsed.success || (live && !id.safeParse(parsed.data.appointmentId).success)) {
    return { error: "Invalid status update." };
  }
  const { appointmentId, status, seen, accepted } = parsed.data;

  try {
    const current = await getAppointment(appointmentId);
    if (!current) return { error: NOT_FOUND };
    if (!isAsSeen(current, seen)) {
      // Done already, by a colleague or by this and the answer got lost.
      if (!isAsSeen(current, { ...seen, status })) return changed();
      refresh();
      return { appointmentId };
    }
    // Enforce the transition rules server-side; the menu in the UI is
    // convenience, not the guard.
    const problem = await statusProblem(current, status);
    if (problem) return { error: problem };

    // Its time was up for grabs, so it may be putting two people in one chair.
    let overlap: boolean | undefined;
    if (!isOpenStatus(current.status)) {
      const found = await findTimeWarning({
        member: current.staff,
        service: timingOf(current),
        startsAt: Date.parse(current.startsAt),
        moving: appointmentId,
        about: ["busy"],
      });
      const warning = unaccepted(found, accepted);
      if (warning) return { warning };
      overlap = goesOver(found, accepted);
    }

    if (!live) {
      return saveInDemo({
        type: "status",
        when: await getNow(),
        id: appointmentId,
        by: "staff",
        from: current.status,
        to: status,
        overlap,
      });
    }

    // Apply the transition only to the appointment it was validated against,
    // so a concurrent change between the read and the write — another user
    // marking it cancelled, or a cascade deleting it — cannot be overwritten.
    // Zero rows touched means the check no longer holds; it must not read as
    // success.
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("appointments")
      .update({ status, ...(overlap !== undefined && { overlap_allowed: overlap }) })
      .eq("id", appointmentId)
      .eq("status", current.status)
      .eq("starts_at", current.startsAt)
      .eq("staff_id", current.staffId)
      .select("id")
      .maybeSingle();
    if (error?.code === OVERLAP) return justTaken(current.staff.name);
    if (error?.code === WRONG_TRANSITION) return changed();
    if (error) throw error;
    if (!data) return changed();
    refresh();
    return { appointmentId };
  } catch (error) {
    logFailure("appointments", "status update", error);
    return { error: UPDATE_FAILED };
  }
}

/** A note only the salon sees. */
export async function saveAppointmentNote(
  appointmentId: string,
  note: string
): Promise<ActionResult> {
  const parsed = staffNoteSchema.safeParse(note);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  try {
    if (!getSupabaseEnv()) {
      const { appointments, now } = await getDemo();
      if (!appointments.some((item) => item.id === appointmentId)) return { error: NOT_FOUND };
      const { error } = await saveInDemo({
        type: "note",
        when: now,
        id: appointmentId,
        text: parsed.data,
      });
      return error ? { error } : {};
    }

    if (!id.safeParse(appointmentId).success) return { error: NOT_FOUND };
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("appointments")
      .update({ staff_note: parsed.data || null })
      .eq("id", appointmentId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: NOT_FOUND };
    refresh();
    return {};
  } catch (error) {
    logFailure("appointments", "note", error);
    return { error: "Couldn't save the note. Try again." };
  }
}

export type FreeTimes = {
  /** Start times, each with everyone who could take it. */
  times?: { startsAt: string; staffIds: string[] }[];
  /** When there are none: the next date with an opening, if one is near. */
  nextDay?: LocalDate | null;
  error?: string;
};

/** When somebody, or anybody who performs the service, is free on a date. */
export async function getFreeTimes({
  serviceId,
  staffId,
  date,
  moving,
}: {
  serviceId: string;
  staffId: string | null;
  date: LocalDate;
  /** The appointment being moved, if it is one. */
  moving?: string;
}): Promise<FreeTimes> {
  if (!isLocalDate(date)) return { error: "Pick a date" };
  try {
    const [services, team, performs, own] = await Promise.all([
      getServices(),
      getStaff(),
      staffId ? null : getStaffServices(),
      moving ? getAppointment(moving) : null,
    ]);
    const service = own ? timingOf(own) : services.find((item) => item.id === serviceId);
    if (!service) return { error: "Selected service no longer exists." };
    const staffIds = team
      .filter(({ id: member, isActive }) =>
        performs ? isActive && performs[member]?.includes(serviceId) : member === staffId
      )
      .map(({ id: member }) => member);

    const { slots, nextDay } = await findFreeTimes({ staffIds, service, date, moving });
    return {
      times: slots.map(({ startsAt, staffIds: free }) => ({
        startsAt: new Date(startsAt).toISOString(),
        staffIds: free,
      })),
      nextDay,
    };
  } catch (error) {
    logFailure("appointments", "free times", error);
    return { error: "Couldn't look up free times. You can still type one in." };
  }
}

export type AppointmentDetails = {
  appointment: AppointmentWithRelations;
  /** What has happened to it, oldest first. */
  events: AppointmentEvent[];
};

/** An appointment as it stands now, and how it got there. */
export async function loadAppointment(
  appointmentId: string
): Promise<Partial<AppointmentDetails> & ActionResult> {
  if (getSupabaseEnv() && !id.safeParse(appointmentId).success) return { error: NOT_FOUND };
  try {
    const [appointment, events] = await Promise.all([
      getAppointment(appointmentId),
      getAppointmentHistory(appointmentId),
    ]);
    return appointment ? { appointment, events } : { error: NOT_FOUND };
  } catch (error) {
    logFailure("appointments", "load", error);
    return { error: "Couldn't load this appointment. Try again." };
  }
}
