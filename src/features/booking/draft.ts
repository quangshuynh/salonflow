import { z } from "zod";

import { bookingTokenSchema, type BookingContact } from "@/lib/validations/booking";

/**
 * A booking that hasn't been made yet: who it's for, and the token that will
 * open it. Kept for this tab only, so that a reload or a detour to pick
 * another time doesn't mean typing it all again, and gone once it is booked.
 */

export type BookingDraft = { token: string; contact: BookingContact };

const EMPTY: BookingContact = { name: "", email: "", phone: "", note: "" };

const storedSchema = z.object({
  token: bookingTokenSchema,
  contact: z.object({
    name: z.string(),
    email: z.string(),
    phone: z.string(),
    note: z.string(),
  }),
});

const keyFor = (slug: string) => `salonflow:booking:${slug}`;

/** What this page has in memory; storage may be full, blocked or cleared. */
const drafts = new Map<string, BookingDraft>();
const listeners = new Set<() => void>();

/**
 * 32 random bytes: the only key to the booking. The browser makes it, rather
 * than the server, so that a request sent twice carries the same one and
 * can't book twice.
 */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function load(slug: string): BookingDraft | null {
  try {
    const stored = window.sessionStorage.getItem(keyFor(slug));
    return stored ? (storedSchema.safeParse(JSON.parse(stored)).data ?? null) : null;
  } catch {
    return null;
  }
}

function keep(slug: string, draft: BookingDraft) {
  drafts.set(slug, draft);
  try {
    window.sessionStorage.setItem(keyFor(slug), JSON.stringify(draft));
  } catch {
    // Still in memory, which lasts until the page is reloaded.
  }
  for (const listener of listeners) listener();
}

/** The same object until something in it changes. */
export function getDraft(slug: string): BookingDraft {
  let draft = drafts.get(slug);
  if (!draft) {
    draft = load(slug) ?? { token: newToken(), contact: EMPTY };
    drafts.set(slug, draft);
  }
  return draft;
}

export function saveContact(slug: string, contact: BookingContact) {
  keep(slug, { ...getDraft(slug), contact });
}

export function clearDraft(slug: string) {
  drafts.delete(slug);
  try {
    window.sessionStorage.removeItem(keyFor(slug));
  } catch {
    // Nothing was stored, then.
  }
  for (const listener of listeners) listener();
}

export function onDraftChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
