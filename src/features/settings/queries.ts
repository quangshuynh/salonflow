import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";

import { demoOffset } from "@/features/demo/clock";
import { getDemo } from "@/features/demo/store";
import type { BusinessSettings } from "@/features/settings/types";
import { getSupabaseEnv } from "@/lib/db/env";
import { mapBusiness, type BusinessRow } from "@/lib/db/mappers";
import { createClient } from "@/lib/db/server";

const COLUMNS =
  "name, email, phone, address, timezone, slug, about, brand_color, online_booking_enabled, booking_interval_min, booking_min_notice_min, booking_max_advance_days, booking_change_notice_min, booking_auto_confirm, reminder_lead_min, subscriptions(plan, staff_limit), account_closures(delete_after)";

/** Read by nearly every page for its time zone, so once per request. */
export const getBusinessSettings = cache(async (): Promise<BusinessSettings> => {
  if (!getSupabaseEnv()) return (await getDemo()).business;

  const supabase = await createClient();
  // RLS scopes businesses to the caller's own business, so no id filter.
  const { data, error } = await supabase.from("businesses").select(COLUMNS).maybeSingle();
  if (error) throw error;
  // The layout says the same, but pages are rendered at the same time as it.
  if (!data) redirect("/onboarding");
  // A salon has at most one of each, which the client's own guess at the
  // types can't know.
  return mapBusiness(data as unknown as BusinessRow);
});

/** The current instant, as this data source sees it. */
export async function getNow(): Promise<number> {
  return getSupabaseEnv() ? Date.now() : (await getDemo()).now;
}

/** What a page needs to show the salon's clock and keep it running. */
export type SalonClock = {
  timeZone: string;
  now: number;
  /** Added to the browser's own clock; only a pinned demo needs it. */
  offset: number;
};

export async function getClock(): Promise<SalonClock> {
  const [{ timeZone }, now] = await Promise.all([getBusinessSettings(), getNow()]);
  return { timeZone, now, offset: getSupabaseEnv() ? 0 : demoOffset() };
}
