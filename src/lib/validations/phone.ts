import { z } from "zod";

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

/** A phone number somebody could be reached on, however they write it. */
export const phoneSchema = z
  .string()
  .transform(plain)
  .pipe(
    z
      .string()
      .min(1, "Enter a phone number")
      .regex(/^[0-9+(). -]+( x\d{1,6})?$/, "Use only digits, spaces and + ( ) . -")
      .refine((value) => value.split(" x")[0].length <= 30, "Phone number is too long")
      .refine(
        (value) => value.split(" x")[0].replace(/\D/g, "").length >= 7,
        "Enter a full phone number"
      )
  );
