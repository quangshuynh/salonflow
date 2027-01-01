import "server-only";

import { getDemo } from "@/features/demo/store";
import type { SalonSchedule } from "@/features/scheduling/types";
import {
  mapClosure,
  mapWindow,
  type ClosureRow,
  type WindowRow,
} from "@/features/booking/mappers";
import { getSupabaseEnv } from "@/lib/db/env";
import { readAllRows } from "@/lib/db/rows";
import { createClient } from "@/lib/db/server";
import { addDays } from "@/lib/time";

type StaffWindowRow = WindowRow & { staff_id: string };
type TimeOffRow = {
  id: string;
  staff_id: string;
  starts_at: string;
  ends_at: string;
  reason: string | null;
};

/**
 * When the salon and everyone in it works, with leave and closures that touch
 * the time from `from` to `to`.
 */
export async function getSalonSchedule(from: number, to: number): Promise<SalonSchedule> {
  const start = new Date(from).toISOString();
  const end = new Date(to).toISOString();
  // Closures are dates on the salon's calendar, which may be a day ahead of
  // UTC or behind it.
  const firstDate = addDays(start.slice(0, 10), -1);
  const lastDate = addDays(end.slice(0, 10), 1);

  if (!getSupabaseEnv()) {
    const { hours, closures, team } = await getDemo();
    return {
      hours,
      closures: closures.filter(
        ({ startsOn, endsOn }) => endsOn >= firstDate && startsOn <= lastDate
      ),
      team: team.map(({ id, hours: own, breaks, timeOff }) => ({
        staffId: id,
        hours: own,
        breaks,
        timeOff: timeOff.filter((leave) => leave.endsAt > start && leave.startsAt < end),
      })),
    };
  }

  const supabase = await createClient();
  const [staff, hours, own, breaks, timeOff, closures] = await Promise.all([
    supabase.from("staff").select("id, follows_business_hours"),
    supabase
      .from("business_hours")
      .select("weekday, starts_min, ends_min")
      .order("weekday")
      .order("starts_min"),
    supabase
      .from("staff_hours")
      .select("staff_id, weekday, starts_min, ends_min")
      .order("weekday")
      .order("starts_min"),
    supabase
      .from("staff_breaks")
      .select("staff_id, weekday, starts_min, ends_min")
      .order("weekday")
      .order("starts_min"),
    readAllRows<TimeOffRow>((first, last) =>
      supabase
        .from("staff_time_off")
        .select("id, staff_id, starts_at, ends_at, reason", { count: "exact" })
        .gt("ends_at", start)
        .lt("starts_at", end)
        .order("starts_at")
        .order("id")
        .range(first, last)
    ),
    readAllRows<ClosureRow & { id: string }>((first, last) =>
      supabase
        .from("business_closures")
        .select("id, starts_on, ends_on, reason", { count: "exact" })
        .gte("ends_on", firstDate)
        .lte("starts_on", lastDate)
        .order("starts_on")
        .order("id")
        .range(first, last)
    ),
  ]);
  for (const { error } of [staff, hours, own, breaks]) {
    if (error) throw error;
  }

  const salonHours = (hours.data as WindowRow[]).map(mapWindow);
  const windowsOf = (rows: unknown, staffId: string) =>
    (rows as StaffWindowRow[]).filter((row) => row.staff_id === staffId).map(mapWindow);

  return {
    hours: salonHours,
    closures: closures.map((row) => ({
      id: row.id,
      ...mapClosure(row),
    })),
    team: (staff.data as { id: string; follows_business_hours: boolean }[]).map(
      ({ id, follows_business_hours }) => ({
        staffId: id,
        hours: follows_business_hours ? salonHours : windowsOf(own.data, id),
        breaks: windowsOf(breaks.data, id),
        timeOff: timeOff
          .filter((row) => row.staff_id === id)
          .map((row) => ({
            id: row.id,
            startsAt: row.starts_at,
            endsAt: row.ends_at,
            reason: row.reason,
          })),
      })
    ),
  };
}
