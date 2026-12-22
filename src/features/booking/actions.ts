"use server";

import {
  BOOKING_REFUSALS,
  isBookingRefusal,
  UNANSWERED,
  type BookingRefusal,
  type BookingResult,
} from "@/features/booking/errors";
import { mapBooking, type BookingRow } from "@/features/booking/mappers";
import type { Booking } from "@/features/booking/types";
import { bookInDemo, cancelInDemo, rescheduleInDemo } from "@/features/demo/booking";
import { DEMO_FULL, getDemo, recordDemoChange, type Demo } from "@/features/demo/store";
import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
import { logFailure } from "@/lib/log";
import {
  bookingRequestSchema,
  bookingTokenSchema,
  rescheduleRequestSchema,
  type BookingRequest,
  type RescheduleRequest,
} from "@/lib/validations/booking";

/**
 * Anyone on the internet can call these. They hold no authority of their own:
 * the database decides what may be booked and which link opens what, and all
 * that happens here is tidying the request up and putting the answer in words.
 */

function refuse(reason: BookingRefusal): BookingResult {
  return { ok: false, reason, message: BOOKING_REFUSALS[reason] };
}

function failed(message: string): BookingResult {
  return { ok: false, reason: "failed", message };
}

/**
 * A token books once: sent again, it gives back what it booked. That isn't
 * what is being asked for if the answer to the first try got lost and the
 * customer has chosen something else since.
 */
function bookedFor({ serviceId, staffId, startsAt }: BookingRequest) {
  return ({ service, staff, ...booked }: Booking): BookingResult =>
    service.id === serviceId &&
    Date.parse(booked.startsAt) === Date.parse(startsAt) &&
    (staffId === null || staff.id === staffId)
      ? { ok: true }
      : { ok: true, earlier: true };
}

export async function createBooking(request: BookingRequest): Promise<BookingResult> {
  const parsed = bookingRequestSchema.safeParse(request);
  if (!parsed.success) {
    const contact = parsed.error.issues.some(({ path }) => path[0] === "contact");
    return refuse(contact ? "invalid_contact" : "invalid_link");
  }
  const { token, slug, serviceId, staffId, startsAt, price, contact } = parsed.data;

  if (!getSupabaseEnv()) {
    return inDemo(
      (demo) =>
        demo.business.slug === slug
          ? bookInDemo(
              demo,
              { token, serviceId, staffId, startsAt: Date.parse(startsAt), price, contact },
              demo.now
            )
          : { refused: "booking_closed" },
      bookedFor(parsed.data)
    );
  }

  return callDatabase(
    "create_booking",
    {
      p_slug: slug,
      p_service_id: serviceId,
      p_staff_id: staffId,
      p_starts_at: startsAt,
      p_name: contact.name,
      p_email: contact.email,
      p_phone: contact.phone,
      p_note: contact.note,
      p_price_cents: Math.round(price * 100),
      p_token: token,
    },
    bookedFor(parsed.data)
  );
}

export async function cancelBooking(token: string): Promise<BookingResult> {
  if (!bookingTokenSchema.safeParse(token).success) return refuse("booking_not_found");
  if (!getSupabaseEnv()) return inDemo((demo) => cancelInDemo(demo, token, demo.now));
  return callDatabase("cancel_booking", { p_token: token });
}

export async function rescheduleBooking(
  request: RescheduleRequest
): Promise<BookingResult> {
  const parsed = rescheduleRequestSchema.safeParse(request);
  if (!parsed.success) return refuse("booking_not_found");
  const { token, startsAt, staffId } = parsed.data;

  if (!getSupabaseEnv()) {
    return inDemo((demo) =>
      rescheduleInDemo(demo, { token, staffId, startsAt: Date.parse(startsAt) }, demo.now)
    );
  }
  return callDatabase("reschedule_booking", {
    p_token: token,
    p_starts_at: startsAt,
    p_staff_id: staffId,
  });
}

const done = (): BookingResult => ({ ok: true });

async function callDatabase(
  name: "create_booking" | "cancel_booking" | "reschedule_booking",
  args: Record<string, unknown>,
  /** What to make of the booking as it now stands. */
  answer: (booking: Booking) => BookingResult = done
): Promise<BookingResult> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(name, args);
    if (!error) return answer(mapBooking(data as BookingRow));
    if (isBookingRefusal(error.message)) return refuse(error.message);
    logFailure("booking", name, error);
  } catch (error) {
    logFailure("booking", name, error);
  }
  return failed(name === "create_booking" ? UNANSWERED.book : UNANSWERED.change);
}

async function inDemo(
  decide: (demo: Demo) => ReturnType<typeof bookInDemo>,
  answer: (booking: Booking) => BookingResult = done
): Promise<BookingResult> {
  const outcome = decide(await getDemo());
  if ("refused" in outcome) return refuse(outcome.refused);
  if ("existing" in outcome) return answer(outcome.existing);
  return (await recordDemoChange(outcome.change)) ? done() : failed(DEMO_FULL);
}
