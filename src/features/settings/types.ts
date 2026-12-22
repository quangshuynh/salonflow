import type { BrandColor } from "@/features/booking/types";

/** A salon's own details and how it takes bookings online. */
export type BusinessSettings = {
  name: string;
  email: string;
  phone: string;
  address: string;
  timeZone: string;
  /** Where its public page lives: /book/<slug>. Null until it chooses one. */
  slug: string | null;
  about: string;
  brandColor: BrandColor;
  onlineBookingEnabled: boolean;
  bookingIntervalMin: number;
  bookingMinNoticeMin: number;
  bookingMaxAdvanceDays: number;
  bookingChangeNoticeMin: number;
  /** False when the salon answers each request itself. */
  bookingAutoConfirm: boolean;
  /** How long before a visit customers are reminded. Null for not at all. */
  reminderLeadMin: number | null;
};
