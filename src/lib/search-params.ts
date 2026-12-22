import { isLocalDate, type LocalDate } from "@/lib/time";

/** Filters and pages live in the address, so they can be linked to and gone back to. */

export type SearchParams = Record<string, string | string[] | undefined>;

type Changes = Record<string, string | null | undefined>;

/** Longer than any name or email address worth looking for. */
const MAX_TEXT = 100;
const MAX_PAGE = 100_000;

export function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The address with some parameters changed. A changed filter starts again at page 1. */
export function hrefWith(pathname: string, current: SearchParams, changes: Changes): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...current, ...changes })) {
    if (key === "page" && !("page" in changes)) continue;
    const text = first(value ?? undefined);
    if (text) params.set(key, text);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function oneOf<Known extends string, Fallback extends string | null>(
  value: string | string[] | undefined,
  known: readonly Known[],
  fallback: Fallback
): Known | Fallback {
  return known.find((item) => item === first(value)) ?? fallback;
}

/** Half-typed years ("0026") are dates too, but never the one that was meant. */
export function dateParam(value: string | string[] | undefined): LocalDate | null {
  const date = first(value) ?? "";
  return isLocalDate(date) && date >= "2000-01-01" && date < "2100-01-01" ? date : null;
}

export function pageNumber(value: string | string[] | undefined): number {
  const page = Number(first(value));
  return Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1;
}

export function text(value: string | string[] | undefined): string {
  return (first(value) ?? "").trim().slice(0, MAX_TEXT);
}
