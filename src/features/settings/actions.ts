"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { DayWindow } from "@/features/scheduling/types";
import { getBusinessSettings } from "@/features/settings/queries";
import { getBusinessId } from "@/lib/db/context";
import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
import { logFailure } from "@/lib/log";
import { todayIn } from "@/lib/time";
import { closureSchema, weekSchema, type ClosureValues } from "@/lib/validations/schedule";
import {
  bookingSettingsSchema,
  businessProfileSchema,
  reminderSchema,
  timeZoneSchema,
  type BookingSettingsValues,
  type BusinessProfileValues,
} from "@/lib/validations/settings";

export type ActionResult = { error?: string };

/**
 * Unlike the CRUD actions this target is never client-supplied — it is the
 * caller's own business, resolved from their profile — so zero affected rows
 * is not a not-found. It means that business stopped being reachable between
 * resolving the profile and writing, which is a failed save.
 */
const SAVE_FAILED = "Couldn't save your changes. Sign out and back in, then try again.";
const TRY_AGAIN = "Couldn't save your changes. Try again.";
const CHECK_FORM = "Check the form for errors.";
const DEMO = "Demo mode: settings aren't saved. Bookings are, so try one of those.";
const SLUG_TAKEN = "Another salon uses that address. Try a different one.";

const CLOSING =
  "Your salon is closing, so it can't take bookings online. Keep it open first, further down this page.";
const UNKNOWN_ZONE = "That time zone isn't available. Pick another one nearby.";
const NEEDS_ZONE =
  "Choose your time zone first, further up this page. Customers book on your salon's clock.";

const UNIQUE = "23505";
/** What the database raises for a zone it doesn't have. */
const INVALID_VALUE = "22023";
/** What it calls the rule that a salon has one before customers can book. */
const ZONE_RULE = "businesses_enabled_needs_timezone_check";

/** Settings reach every page, through the salon's clock if nothing else. */
function refresh() {
  revalidatePath("/", "layout");
}

async function updateBusiness(
  action: string,
  changes: Record<string, unknown>
): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("businesses")
      .update(changes)
      .eq("id", await getBusinessId())
      .select("id")
      .maybeSingle();
    if (error?.code === UNIQUE) return { error: SLUG_TAKEN };
    if (error?.code === INVALID_VALUE) return { error: UNKNOWN_ZONE };
    if (error?.message === "account_closing") return { error: CLOSING };
    if (error?.message.includes(ZONE_RULE)) return { error: NEEDS_ZONE };
    if (error) throw error;
    if (!data) return { error: SAVE_FAILED };
  } catch (error) {
    logFailure("settings", action, error);
    return { error: TRY_AGAIN };
  }
  refresh();
  return {};
}

export async function updateBusinessProfile(
  values: BusinessProfileValues
): Promise<ActionResult> {
  const parsed = businessProfileSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };
  if (!getSupabaseEnv()) return { error: DEMO };
  const { name, email, phone, address, about } = parsed.data;
  return updateBusiness("update profile", { name, email, phone, address, about: about || null });
}

/**
 * Changes the clock everything is shown on. Appointments are instants, so
 * the ones already made stay when they are and read differently.
 */
export async function updateTimeZone(timeZone: string): Promise<ActionResult> {
  const parsed = timeZoneSchema.safeParse(timeZone);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!getSupabaseEnv()) return { error: DEMO };
  return updateBusiness("update time zone", { timezone: parsed.data });
}

export async function updateBookingSettings(
  values: BookingSettingsValues
): Promise<ActionResult> {
  const parsed = bookingSettingsSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };
  if (!getSupabaseEnv()) return { error: DEMO };
  const settings = parsed.data;
  return updateBusiness("update booking settings", {
    online_booking_enabled: settings.enabled,
    slug: settings.slug || null,
    brand_color: settings.brandColor,
    booking_interval_min: settings.intervalMin,
    booking_min_notice_min: settings.minNoticeMin,
    booking_max_advance_days: settings.maxAdvanceDays,
    booking_change_notice_min: settings.changeNoticeMin,
    booking_auto_confirm: settings.autoConfirm,
  });
}

/** How many minutes before a visit customers are reminded; null for not at all. */
export async function updateReminder(leadMin: number | null): Promise<ActionResult> {
  const parsed = reminderSchema.safeParse(leadMin);
  if (!parsed.success) return { error: "Pick when to send reminders." };
  if (!getSupabaseEnv()) return { error: DEMO };
  return updateBusiness("update reminder", { reminder_lead_min: parsed.data });
}

/** Replaces the salon's weekly opening hours, all at once or not at all. */
export async function saveBusinessHours(hours: DayWindow[]): Promise<ActionResult> {
  const parsed = weekSchema.safeParse(hours);
  if (!parsed.success) return { error: CHECK_FORM };
  if (!getSupabaseEnv()) return { error: DEMO };

  const supabase = await createClient();
  const { error } = await supabase.rpc("replace_business_hours", {
    windows: parsed.data.map(({ weekday, startsMin, endsMin }) => ({
      weekday,
      starts_min: startsMin,
      ends_min: endsMin,
    })),
  });
  if (error) {
    logFailure("settings", "save hours", error);
    return { error: TRY_AGAIN };
  }
  refresh();
  return {};
}

export async function addClosure(values: ClosureValues): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };

  try {
    const { timeZone } = await getBusinessSettings();
    const parsed = closureSchema(todayIn(timeZone)).safeParse(values);
    if (!parsed.success) return { error: parsed.error.issues[0].message };

    const supabase = await createClient();
    const { error } = await supabase.from("business_closures").insert({
      business_id: await getBusinessId(),
      starts_on: parsed.data.startsOn,
      ends_on: parsed.data.endsOn,
      reason: parsed.data.reason || null,
    });
    if (error) throw error;
  } catch (error) {
    logFailure("settings", "add closure", error);
    return { error: TRY_AGAIN };
  }
  refresh();
  return {};
}

export async function removeClosure(id: string): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!z.uuid().safeParse(id).success) return { error: "Invalid closed day." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_closures")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    logFailure("settings", "remove closure", error);
    return { error: TRY_AGAIN };
  }
  if (!data) return { error: "That was already removed." };
  refresh();
  return {};
}
