/**
 * Why a booking, or a change to one, was refused. The database raises these
 * names (migration 0007) and the demo returns them, so the words customers
 * read are written once, here.
 */
export const BOOKING_REFUSALS = {
  slot_unavailable:
    "Someone just took that time. Your details are saved, so pick another and carry on.",
  price_changed:
    "The price of this service changed while you were booking. Check the new price before you confirm.",
  service_unavailable: "This service can't be booked online any more. Pick another one.",
  booking_closed: "This salon has paused online booking. Contact them to make an appointment.",
  invalid_contact: "Check your name, email, and phone number.",
  too_many_bookings:
    "This salon can't take more online bookings from you right now. Contact them directly instead.",
  invalid_link: "Something went wrong with this booking. Reload the page and try again.",
  booking_not_found: "We can't find this appointment. The link may be incomplete or out of date.",
  not_changeable: "This appointment is over or already cancelled, so it can't be changed.",
  too_late: "It's too close to your appointment to change it online. Contact the salon instead.",
  too_many_changes:
    "You've moved this appointment several times today. Contact the salon to move it again.",
} as const;

export type BookingRefusal = keyof typeof BOOKING_REFUSALS;

export type BookingResult =
  | {
      ok: true;
      /** The booking there is was made by an earlier try, and isn't what was asked for now. */
      earlier?: true;
    }
  | { ok: false; reason: BookingRefusal | "failed"; message: string };

/**
 * For when no answer came back, so nobody knows whether it went through.
 * Every one of these can safely be repeated.
 */
export const UNANSWERED = {
  book: "We didn't hear back, so we can't tell whether that went through. Try again: it won't book you twice.",
  change:
    "We didn't hear back, so we can't tell whether that went through. Check your connection and try again.",
} as const;

/** Waits for a booking action, turning a request that never arrived into an answer. */
export async function settle(
  action: Promise<BookingResult>,
  unanswered: string
): Promise<BookingResult> {
  try {
    return await action;
  } catch {
    return { ok: false, reason: "failed", message: unanswered };
  }
}

export function isBookingRefusal(value: string): value is BookingRefusal {
  return Object.hasOwn(BOOKING_REFUSALS, value);
}
