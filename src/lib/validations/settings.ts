import { z } from "zod";

import { BRAND_COLORS } from "@/features/booking/types";
import { isValidTimeZone, UNSET_TIME_ZONE } from "@/lib/time";

export const businessProfileSchema = z.object({
  name: z.string().trim().min(2, "Business name must be at least 2 characters").max(80, "Name is too long"),
  email: z.email("Enter a valid email address"),
  phone: z
    .string()
    .min(7, "Enter a valid phone number")
    .regex(/^[\d\s()+-]+$/, "Phone can only contain digits and ( ) + -"),
  address: z.string().trim().min(5, "Enter the business address").max(200, "Address is too long"),
  /** Shown at the top of the booking page. */
  about: z.string().trim().max(600, "Keep it to 600 characters or fewer"),
});

export type BusinessProfileValues = z.infer<typeof businessProfileSchema>;

export const timeZoneSchema = z
  .string()
  .refine((zone) => zone !== UNSET_TIME_ZONE && isValidTimeZone(zone), "Pick a time zone");

/** The choices offered for each rule; the database accepts a wider range. */
export const BOOKING_CHOICES = {
  intervalMin: [5, 10, 15, 20, 30, 60],
  minNoticeMin: [0, 60, 120, 240, 720, 1440, 2880],
  maxAdvanceDays: [14, 30, 60, 90, 180, 365],
  changeNoticeMin: [0, 120, 720, 1440, 2880, 4320],
} as const;

export const bookingSettingsSchema = z
  .object({
    enabled: z.boolean(),
    /** The last part of the booking page's address; empty for none yet. */
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^$|^[a-z0-9]([a-z0-9-]{1,46})[a-z0-9]$/,
        "Use 3 to 48 letters, numbers and dashes, starting and ending with a letter or number"
      ),
    brandColor: z.enum(BRAND_COLORS),
    intervalMin: z.number().refine((value) => [5, 10, 15, 20, 30, 60].includes(value), "Pick one"),
    minNoticeMin: z.number().int().min(0).max(43_200),
    maxAdvanceDays: z.number().int().min(1).max(365),
    changeNoticeMin: z.number().int().min(0).max(20_160),
    autoConfirm: z.boolean(),
  })
  .refine(({ enabled, slug }) => !enabled || slug !== "", {
    path: ["slug"],
    error: "Choose an address before turning online booking on",
  });

export type BookingSettingsValues = z.infer<typeof bookingSettingsSchema>;

/** The choices offered; the database accepts anything from an hour to a week. */
export const REMINDER_CHOICES = [120, 1440, 2880, 4320] as const;
export const reminderSchema = z.number().int().min(60).max(10_080).nullable();
