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
  /** The salon's arrangement with SalonFlow, which it can read but not edit. */
  account: {
    /** As in features/account/plans.ts. */
    plan: string;
    /** People on the team at one time. Null for as many as they like. */
    staffLimit: number | null;
    /** From when everything can be deleted, once somebody has asked for that. */
    deleteAfter: string | null;
  };
};
