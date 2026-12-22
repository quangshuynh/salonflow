import "server-only";

import { cache } from "react";
import { z } from "zod";

import {
  compareClocks,
  mapBooking,
  mapSalonPage,
  mapSchedule,
  type BookingRow,
  type BookingScheduleRow,
  type SalonPageRow,
} from "@/features/booking/mappers";
import type { Availability, Booking, SalonPage } from "@/features/booking/types";
import {
  demoAppointmentId,
  demoBooking,
  demoSalonPage,
  demoSchedule,
} from "@/features/demo/booking";
import { getDemo } from "@/features/demo/store";
import { findAvailability } from "@/features/scheduling/availability";
import type { AvailabilityQuery } from "@/features/scheduling/types";
import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
import { logFailure } from "@/lib/log";
import { addDays, todayIn, type LocalDate } from "@/lib/time";
import { bookingTokenSchema } from "@/lib/validations/booking";

/**
 * What the public booking pages read. In live mode every answer comes from a
 * database function meant for strangers (migration 0007), never from a table.
 */

/** Null for a salon that doesn't exist or doesn't take bookings online. */
export const getSalonPage = cache(async (slug: string): Promise<SalonPage | null> => {
  const wanted = slug.toLowerCase();
  if (!getSupabaseEnv()) {
    const demo = await getDemo();
    return demo.business.slug === wanted ? demoSalonPage(demo, demo.now) : null;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_booking_page", { p_slug: wanted });
  if (error) throw error;
  return data ? mapSalonPage(data as SalonPageRow) : null;
});

/** The booking behind a link, or null if it doesn't open anything. */
export const getBooking = cache(async (token: string): Promise<Booking | null> => {
  if (!bookingTokenSchema.safeParse(token).success) return null;
  if (!getSupabaseEnv()) {
    const demo = await getDemo();
    return demoBooking(demo, token, demo.now);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_booking", { p_token: token });
  if (error) throw error;
  return data ? mapBooking(data as BookingRow) : null;
});

/** The appointment on the salon's side of the demo; null when this is real. */
export async function getDemoAppointmentId(token: string): Promise<string | null> {
  if (getSupabaseEnv()) return null;
  const demo = await getDemo();
  return demoAppointmentId(demo, token, demo.now) ?? null;
}

export type AvailabilityRequest = {
  slug: string;
  serviceId: string;
  /** Null for anyone who is available. */
  staffId: string | null;
  from: LocalDate;
  days: number;
  /** The booking being moved, whose own time counts as free. */
  token?: string;
};

type Schedule = Omit<AvailabilityQuery, "from" | "days" | "now"> & {
  /** The only days whose times would be booked as shown. The demo has no such doubts. */
  agreed?: Set<LocalDate>;
};
type ReadSchedule = (from: LocalDate, days: number) => Promise<Schedule | null>;

/** The most days the database answers for at once. */
const MAX_DAYS = 62;

/** Null when the salon or service can't be booked. */
export async function getAvailability(
  request: AvailabilityRequest
): Promise<Availability | null> {
  const { read, now } = await scheduleSource(request);
  const { from } = request;
  const days = Math.min(Math.max(request.days, 1), MAX_DAYS);

  const schedule = await read(from, days);
  if (!schedule) return null;
  const find = ({ staff, agreed, ...rest }: Schedule, start: LocalDate, length: number) =>
    findAvailability({
      ...rest,
      staff: staff.filter(({ staffId }) => !request.staffId || staffId === request.staffId),
      from: start,
      days: length,
      now,
    }).map((day): typeof day =>
      agreed?.has(day.date) === false && day.slots.length > 0
        ? { ...day, status: "out-of-range", slots: [] }
        : day
    );

  const found = find(schedule, from, days);

  // Nothing here? Say when there is, instead of making people hunt for it.
  let nextOpening: LocalDate | null = null;
  if (!found.some(({ status }) => status === "open")) {
    const today = todayIn(schedule.timeZone, now);
    const last = addDays(today, schedule.rules.maxAdvanceDays);
    let start = addDays(from, days);
    // Anyone can ask about any date; don't walk here from a century ago.
    if (start < today) start = today;
    while (nextOpening === null && start <= last) {
      const later = await read(start, MAX_DAYS);
      if (!later) break;
      nextOpening =
        find(later, start, MAX_DAYS).find(({ status }) => status === "open")?.date ?? null;
      start = addDays(start, MAX_DAYS);
    }
  }

  return {
    days: found.map(({ date, status, reason, slots }) => ({
      date,
      status,
      reason,
      times: slots.map(({ startsAt }) => new Date(startsAt).toISOString()),
    })),
    nextOpening,
  };
}

/** Where one salon's schedule for one service comes from. */
async function scheduleSource({
  slug,
  serviceId,
  token,
}: AvailabilityRequest): Promise<{ read: ReadSchedule; now: number }> {
  if (!getSupabaseEnv()) {
    const demo = await getDemo();
    const known = demo.business.slug === slug;
    const moving = token ? demoAppointmentId(demo, token, demo.now) : undefined;
    return {
      now: demo.now,
      read: async () => (known ? demoSchedule(demo, serviceId, moving) : null),
    };
  }

  const now = Date.now();
  // The function would refuse a malformed id with a type error.
  if (!z.uuid().safeParse(serviceId).success) return { now, read: async () => null };

  const supabase = await createClient();
  return {
    now,
    read: async (from, days) => {
      const { data, error } = await supabase.rpc("get_booking_schedule", {
        p_slug: slug,
        p_service_id: serviceId,
        p_from: from,
        p_days: days,
        ...(token ? { p_token: token } : {}),
      });
      if (error) throw error;
      if (!data) return null;
      const row = data as BookingScheduleRow;
      const { agreed, disputed } = compareClocks(row);
      if (disputed.length > 0) {
        logFailure("booking", "comparing clocks", {
          message: `the database and this server disagree about the time in ${row.timezone} on ${disputed.length} days from ${disputed[0]}`,
        });
      }
      return { ...mapSchedule(row), agreed };
    },
  };
}
