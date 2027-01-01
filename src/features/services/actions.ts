"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getBusinessId } from "@/lib/db/context";
import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
import { logFailure } from "@/lib/log";
import { serviceSchema, type ServiceFormValues } from "@/lib/validations/service";

export type ActionResult = { error?: string };

/** Postgres foreign-key violation — the service has appointment history. */
const FK_VIOLATION = "23503";

/**
 * RLS filters an invisible row out of an UPDATE or DELETE without raising, so
 * a mutation aimed at another tenant reports zero rows rather than an error.
 * Deliberately ambiguous: it must not reveal whether the row exists elsewhere.
 */
const NOT_FOUND = "That service no longer exists, or isn't yours to change.";
const CHECK_FORM = "Check the form for errors.";
const SAVE_FAILED = "Couldn't save this service. Try again.";
const DEMO = "Demo mode: changes to the menu aren't saved. Bookings are, so try one of those.";

/** Pages that show the menu, or anything booked from it. */
function refresh() {
  for (const route of ["/services", "/staff", "/calendar", "/appointments", "/dashboard", "/reports"]) {
    revalidatePath(route);
  }
}

function toRow(values: ServiceFormValues) {
  return {
    name: values.name,
    category: values.category,
    duration_min: values.durationMin,
    price_cents: Math.round(values.price * 100),
    description: values.description || null,
    buffer_before_min: values.bufferBeforeMin,
    buffer_after_min: values.bufferAfterMin,
    online_booking: values.onlineBooking,
  };
}

/** Replaces who performs a service, all at once or not at all. */
async function saveStaff(serviceId: string, staffIds: string[]): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_service_staff", {
    target_service_id: serviceId,
    staff_ids: staffIds,
  });
  if (error) throw error;
}

export async function createService(values: ServiceFormValues): Promise<ActionResult> {
  const parsed = serviceSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };
  if (!getSupabaseEnv()) return { error: DEMO };

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("services")
      .insert({ business_id: await getBusinessId(), ...toRow(parsed.data) })
      .select("id")
      .single();
    if (error) throw error;
    try {
      await saveStaff((data as { id: string }).id, parsed.data.staffIds);
    } catch (error) {
      logFailure("services", "assign staff", error);
      refresh();
      return {
        error: "The service was added, but not who performs it. Close this, then edit it from the list.",
      };
    }
  } catch (error) {
    logFailure("services", "insert", error);
    return { error: SAVE_FAILED };
  }
  refresh();
  return {};
}

export async function updateService(
  id: string,
  values: ServiceFormValues
): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!z.uuid().safeParse(id).success) return { error: "Invalid service." };
  const parsed = serviceSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("services")
      .update(toRow(parsed.data))
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: NOT_FOUND };
    await saveStaff(id, parsed.data.staffIds);
  } catch (error) {
    logFailure("services", "update", error);
    return { error: SAVE_FAILED };
  }
  refresh();
  return {};
}

/** Takes a service off the menu, or puts it back, without losing its past. */
export async function setServiceActive(id: string, active: boolean): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!z.uuid().safeParse(id).success) return { error: "Invalid service." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("services")
    .update({ is_active: active })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    logFailure("services", "set active", error);
    return { error: SAVE_FAILED };
  }
  if (!data) return { error: NOT_FOUND };
  refresh();
  return {};
}

export async function deleteService(id: string): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!z.uuid().safeParse(id).success) return { error: "Invalid service." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("services")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error?.code === FK_VIOLATION) {
    return {
      error:
        "This service has appointment history and can't be deleted. Take it off the menu instead: past appointments keep it, and nobody can book it.",
    };
  }
  if (error) {
    logFailure("services", "delete", error);
    return { error: "Couldn't delete this service. Try again." };
  }
  // Checked after the error branch so a restricted delete still reports why.
  if (!data) return { error: NOT_FOUND };
  refresh();
  return {};
}
