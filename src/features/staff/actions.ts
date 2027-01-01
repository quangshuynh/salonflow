"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getBusinessSettings } from "@/features/settings/queries";
import { getBusinessId } from "@/lib/db/context";
import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
import { logFailure } from "@/lib/log";
import { addDays, clockToMinutes, todayIn, zonedToInstant } from "@/lib/time";
import { timeOffSchema, type TimeOffValues } from "@/lib/validations/schedule";
import {
  staffScheduleSchema,
  staffSchema,
  type StaffFormValues,
  type StaffScheduleValues,
} from "@/lib/validations/staff";

export type ActionResult = { error?: string };

/** Postgres foreign-key violation — they have appointments to their name. */
const FK_VIOLATION = "23503";
/** What the schedule functions raise for someone the caller can't see. */
const NO_ROW = "P0002";

/**
 * RLS filters an invisible row out of an UPDATE or DELETE without raising, so
 * a mutation aimed at another tenant reports zero rows rather than an error.
 * Deliberately ambiguous: it must not reveal whether the row exists elsewhere.
 */
const NOT_FOUND = "That staff member no longer exists, or isn't yours to change.";
const CHECK_FORM = "Check the form for errors.";
const INVALID = "Invalid staff member.";
const SAVE_FAILED = "Couldn't save this. Try again.";
/** What the database raises for one person more than the plan allows. */
const LIMIT_REACHED = "staff_limit_reached";
const TEAM_FULL =
  "Your team is as big as your plan allows. If somebody no longer works here, take them off the team to make room.";
const DEMO = "Demo mode: changes to the team aren't saved. Bookings are, so try one of those.";

/** Pages that show the team, or appointments with them. */
function refresh() {
  for (const route of ["/staff", "/calendar", "/appointments", "/dashboard", "/reports", "/services"]) {
    revalidatePath(route);
  }
  revalidatePath("/staff/[id]", "page");
}

function isId(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

async function saveServices(staffId: string, serviceIds: string[]): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_staff_services", {
    target_staff_id: staffId,
    service_ids: serviceIds,
  });
  if (error) throw error;
}

export async function createStaff(values: StaffFormValues): Promise<ActionResult> {
  const parsed = staffSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };
  if (!getSupabaseEnv()) return { error: DEMO };
  const { name, role, onlineBooking, serviceIds } = parsed.data;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("staff")
      .insert({ business_id: await getBusinessId(), name, role, online_booking: onlineBooking })
      .select("id")
      .single();
    if (error?.message === LIMIT_REACHED) return { error: TEAM_FULL };
    if (error) throw error;
    try {
      await saveServices((data as { id: string }).id, serviceIds);
    } catch (error) {
      logFailure("staff", "assign services", error);
      refresh();
      return {
        error: `${name} was added, but not the services they perform. Close this, then choose them on their page.`,
      };
    }
  } catch (error) {
    logFailure("staff", "insert", error);
    return { error: SAVE_FAILED };
  }
  refresh();
  return {};
}

export async function updateStaff(id: string, values: StaffFormValues): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!isId(id)) return { error: INVALID };
  const parsed = staffSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };
  const { name, role, onlineBooking, serviceIds } = parsed.data;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("staff")
      .update({ name, role, online_booking: onlineBooking })
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: NOT_FOUND };
    await saveServices(id, serviceIds);
  } catch (error) {
    logFailure("staff", "update", error);
    return { error: SAVE_FAILED };
  }
  refresh();
  return {};
}

/** Marks somebody as having left, or back again, keeping their appointments. */
export async function setStaffActive(id: string, active: boolean): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!isId(id)) return { error: INVALID };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff")
    .update({ is_active: active })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error?.message === LIMIT_REACHED) return { error: TEAM_FULL };
  if (error) {
    logFailure("staff", "set active", error);
    return { error: SAVE_FAILED };
  }
  if (!data) return { error: NOT_FOUND };
  refresh();
  return {};
}

export async function deleteStaff(id: string): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!isId(id)) return { error: INVALID };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  // Migration 0005: removing somebody used to take their appointments, and
  // the salon's takings, with them.
  if (error?.code === FK_VIOLATION) {
    return {
      error:
        "They have appointments, so they can't be deleted. Mark them as no longer working here instead: the appointments stay, and nobody can book them.",
    };
  }
  if (error) {
    logFailure("staff", "delete", error);
    return { error: "Couldn't delete them. Try again." };
  }
  if (!data) return { error: NOT_FOUND };
  refresh();
  // Their own page went with them.
  redirect("/staff");
}

/** Replaces somebody's weekly hours and breaks, all at once or not at all. */
export async function saveStaffSchedule(
  id: string,
  values: StaffScheduleValues
): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!isId(id)) return { error: INVALID };
  const parsed = staffScheduleSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };

  const toRows = (windows: StaffScheduleValues["hours"]) =>
    windows.map(({ weekday, startsMin, endsMin }) => ({
      weekday,
      starts_min: startsMin,
      ends_min: endsMin,
    }));
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_staff_schedule", {
    target_staff_id: id,
    use_business_hours: parsed.data.followsBusinessHours,
    hours: toRows(parsed.data.hours),
    breaks: toRows(parsed.data.breaks),
  });
  if (error?.code === NO_ROW) return { error: NOT_FOUND };
  if (error) {
    logFailure("staff", "save schedule", error);
    return { error: SAVE_FAILED };
  }
  refresh();
  return {};
}

export async function addTimeOff(staffId: string, values: TimeOffValues): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!isId(staffId)) return { error: INVALID };

  try {
    const { timeZone } = await getBusinessSettings();
    const parsed = timeOffSchema(todayIn(timeZone)).safeParse(values);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    const { allDay, startsOn, endsOn, startsAt, endsAt, reason } = parsed.data;
    const from = zonedToInstant(startsOn, allDay ? 0 : clockToMinutes(startsAt), timeZone);
    const to = allDay
      ? zonedToInstant(addDays(endsOn, 1), 0, timeZone)
      : zonedToInstant(endsOn, clockToMinutes(endsAt), timeZone);

    const supabase = await createClient();
    const { error } = await supabase.from("staff_time_off").insert({
      business_id: await getBusinessId(),
      staff_id: staffId,
      starts_at: new Date(from).toISOString(),
      ends_at: new Date(to).toISOString(),
      reason: reason || null,
    });
    // The composite key refuses somebody from another salon.
    if (error?.code === FK_VIOLATION) return { error: NOT_FOUND };
    if (error) throw error;
  } catch (error) {
    logFailure("staff", "add time off", error);
    return { error: SAVE_FAILED };
  }
  refresh();
  return {};
}

export async function removeTimeOff(id: string): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!isId(id)) return { error: "Invalid time off." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff_time_off")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    logFailure("staff", "remove time off", error);
    return { error: SAVE_FAILED };
  }
  if (!data) return { error: "That time off was already removed." };
  refresh();
  return {};
}
