import { z } from "zod";

/**
 * Who somebody is and how to reach them. The booking page and the salon's own
 * forms go by the same rules, so what one of them took the other can save.
 */

export const nameSchema = (missing: string) =>
  z.string().trim().min(1, missing).max(100, "Name must be 100 characters or fewer");

const email = z
  .string()
  .trim()
  .max(254, "Email address is too long")
  .refine(
    (value) => value === "" || z.email().safeParse(value).success,
    "Enter an email address like name@example.com"
  );

export const emailSchema = (missing: string) => email.min(1, missing);
/** An email address, or nothing at all. */
export const optionalEmailSchema = email;

/**
 * Copied from a contact, a number brings along marks nobody can see, spaces
 * that don't break, and somebody's nicer dash. What it says is still a number,
 * perhaps with an extension.
 */
function plain(typed: string): string {
  return typed
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/[\p{Pd}\u2212]/gu, "-")
    .replace(/\s+/g, " ")
    .replace(/,?\s*(?:extension|ext|x)\.?\s*(\d+)\s*$/i, " x$1")
    .trim();
}

const phone = z
  .string()
  .regex(/^$|^[0-9+(). -]+( x\d{1,6})?$/, {
    error: "Use only digits, spaces and + ( ) . -",
    abort: true,
  })
  .refine((value) => value.split(" x")[0].length <= 30, "Phone number is too long")
  .refine(
    (value) => value === "" || value.split(" x")[0].replace(/\D/g, "").length >= 7,
    "Enter a full phone number"
  );

/** A phone number somebody could be reached on, however they write it. */
export const phoneSchema = z
  .string()
  .transform(plain)
  .pipe(phone.min(1, "Enter a phone number"));
/** The same, or nothing at all. */
export const optionalPhoneSchema = z.string().transform(plain).pipe(phone);
