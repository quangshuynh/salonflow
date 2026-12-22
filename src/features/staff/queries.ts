import "server-only";

import { cache } from "react";

import { getDemo } from "@/features/demo/store";
import { getSupabaseEnv } from "@/lib/db/env";
import { mapStaff, type StaffRow } from "@/lib/db/mappers";
import { readAllRows } from "@/lib/db/rows";
import { createClient } from "@/lib/db/server";
import type { StaffMember } from "@/types";

/** Everyone, in the order they joined, people who have left included. */
export const getStaff = cache(async (): Promise<StaffMember[]> => {
  if (!getSupabaseEnv()) return (await getDemo()).team;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff")
    .select("*")
    .order("created_at")
    .order("id");
  if (error) throw error;
  return (data as StaffRow[]).map(mapStaff);
});

/** Which services each person performs, by staff id. */
export const getStaffServices = cache(async (): Promise<Record<string, string[]>> => {
  if (!getSupabaseEnv()) {
    const { team } = await getDemo();
    return Object.fromEntries(team.map(({ id, serviceIds }) => [id, serviceIds]));
  }

  const supabase = await createClient();
  const rows = await readAllRows<{ staff_id: string; service_id: string }>((first, last) =>
    supabase
      .from("staff_services")
      .select("staff_id, service_id", { count: "exact" })
      .order("staff_id")
      .order("service_id")
      .range(first, last)
  );

  const byStaff: Record<string, string[]> = {};
  for (const { staff_id, service_id } of rows) {
    (byStaff[staff_id] ??= []).push(service_id);
  }
  return byStaff;
});
