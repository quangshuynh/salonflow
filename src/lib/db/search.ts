import type { Customer } from "@/types";

/** Finding a customer by a piece of text the user typed. */

/**
 * The digits of what can only be part of a phone number. Everybody writes
 * them in their own way, and nobody remembers which when they look one up.
 */
function phoneDigits(text: string): string | null {
  const digits = text.replace(/\D/g, "");
  return digits.length >= 3 && /^[\d\s+().\p{Pd}]+$/u.test(text) ? digits : null;
}

export function matchesCustomer(
  text: string,
  { name, email, phone }: Pick<Customer, "name" | "email" | "phone">
): boolean {
  const wanted = text.trim().toLowerCase();
  const digits = phoneDigits(wanted);
  return (
    [name, email, phone].some((value) => value.toLowerCase().includes(wanted)) ||
    (digits !== null && phone.replace(/\D/g, "").includes(digits))
  );
}

/**
 * The same as a PostgREST `or` filter for the customers table, or null when
 * there is nothing to look for.
 *
 * Commas, brackets and quotes mean something in that syntax, and % _ and \
 * in LIKE patterns, so both layers are escaped: what was typed is only ever
 * text to look for.
 */
export function customerFilter(text: string): string | null {
  const wanted = text.trim().slice(0, 100);
  if (!wanted) return null;
  const pattern = `%${wanted.replace(/[\\%_]/g, "\\$&")}%`;
  const quoted = `"${pattern.replace(/[\\"]/g, "\\$&")}"`;
  const filters = ["name", "email", "phone"].map((column) => `${column}.ilike.${quoted}`);
  // The same digits in the same order, whatever stands between them.
  const digits = phoneDigits(wanted);
  if (digits) filters.push(`phone.match."${[...digits].join("[^0-9]*")}"`);
  return filters.join(",");
}
