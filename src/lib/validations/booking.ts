import { z } from "zod";

import { isLocalDate } from "@/lib/time";

/**
 * What a customer types when they book. The database checks the same limits
 * again (migration 0007); keep these at least as strict, so a form that
 * passes here is never refused there.
 */
export const bookingContactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name")
    .max(100, "Name must be 100 characters or fewer"),
  email: z
    .string()
    .trim()
    .min(1, "Enter your email address")
    .max(254, "Email address is too long")
    .pipe(z.email("Enter an email address like name@example.com")),
  phone: z
    .string()
    .trim()
    .min(1, "Enter your phone number")
    .max(30, "Phone number is too long")
    .regex(/^[0-9+(). -]+$/, "Use only digits, spaces and + ( ) . -")
    .refine((value) => value.replace(/\D/g, "").length >= 7, "Enter a full phone number"),
  note: z.string().trim().max(500, "Keep your note to 500 characters or fewer"),
});

export type BookingContact = z.infer<typeof bookingContactSchema>;

/** 32 random bytes in base64url, made by the customer's browser. */
const token = z.string().regex(/^[A-Za-z0-9_-]{43,128}$/);
const id = z.string().min(1).max(64);
const startsAt = z.iso.datetime({ offset: true });

export const bookingRequestSchema = z.object({
  token,
  slug: z.string().min(1).max(64),
  serviceId: id,
  /** Null for anyone who is available. */
  staffId: id.nullable(),
  startsAt,
  /** The price the customer was shown. */
  price: z.number().min(0).max(1_000_000),
  contact: bookingContactSchema,
});

export type BookingRequest = z.infer<typeof bookingRequestSchema>;

export const rescheduleRequestSchema = z.object({
  token,
  startsAt,
  staffId: id.nullable(),
});

export type RescheduleRequest = z.infer<typeof rescheduleRequestSchema>;

export const bookingTokenSchema = token;

/** Asking which times are free. Arrives as a web address, so all of it is text. */
export const availabilityQuerySchema = z.object({
  staff: id.optional(),
  from: z.string().refine(isLocalDate),
});
