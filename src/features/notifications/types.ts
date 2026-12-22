import type { Booking } from "@/features/booking/types";

/** What a customer can hear about a booking they made online (migration 0008). */
export const NOTIFICATION_KINDS = [
  "requested",
  "booked",
  "confirmed",
  "declined",
  "cancelled",
  "changed",
  "reminder",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** A message taken from the queue, to be written and sent. */
export type DueNotification = {
  id: string;
  kind: NotificationKind;
  /** Where to send it. */
  email: string;
  /** Opens the booking. Made for this one message and kept nowhere else. */
  token: string;
  booking: Booking;
};

export type Email = { subject: string; text: string; html: string };
