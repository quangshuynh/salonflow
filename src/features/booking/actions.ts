"use server";

import {
  BOOKING_REFUSALS,
  isBookingRefusal,
  type BookingRefusal,
} from "@/features/booking/errors";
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

export type BookingResult =
  | { ok: true }
  | { ok: false; reason: BookingRefusal | "failed"; message: string };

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

/** Safe to say because a repeat with the same token never books twice. */
const TRY_AGAIN =
  "We couldn't reach the salon's calendar. Nothing you entered is lost, and trying again won't book you twice.";

export async function createBooking(request: BookingRequest): Promise<BookingResult> {
  const parsed = bookingRequestSchema.safeParse(request);
  if (!parsed.success) {
    const contact = parsed.error.issues.some(({ path }) => path[0] === "contact");
    return refuse(contact ? "invalid_contact" : "invalid_link");
  }
  const { token, slug, serviceId, staffId, startsAt, price, contact } = parsed.data;

  if (!getSupabaseEnv()) {
    return inDemo((demo) =>
      demo.business.slug === slug
        ? bookInDemo(
            demo,
            { token, serviceId, staffId, startsAt: Date.parse(startsAt), price, contact },
            demo.now
          )
        : { refused: "booking_closed" }
    );
  }

  return callDatabase("create_booking", {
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
  });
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

async function callDatabase(
  name: "create_booking" | "cancel_booking" | "reschedule_booking",
  args: Record<string, unknown>
): Promise<BookingResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc(name, args);
    if (!error) return { ok: true };
    if (isBookingRefusal(error.message)) return refuse(error.message);
    logFailure("booking", name, error);
  } catch (error) {
    logFailure("booking", name, error);
  }
  return failed(TRY_AGAIN);
}

async function inDemo(
  decide: (demo: Demo) => ReturnType<typeof bookInDemo>
): Promise<BookingResult> {
  const outcome = decide(await getDemo());
  if ("refused" in outcome) return refuse(outcome.refused);
  if ("change" in outcome && !(await recordDemoChange(outcome.change))) {
    return failed(DEMO_FULL);
  }
  return { ok: true };
}
