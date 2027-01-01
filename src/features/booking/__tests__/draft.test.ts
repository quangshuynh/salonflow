import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  finishDraft,
  forgetBooked,
  getBooked,
  getDraft,
  newToken,
  saveContact,
} from "@/features/booking/draft";
import { bookingTokenSchema } from "@/lib/validations/booking";

const contact = { name: "Ana Ruiz", email: "ana@example.com", phone: "555 010 1234", note: "" };

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

/** What a reload does: the page's memory goes, the tab's storage stays. */
async function reload() {
  vi.resetModules();
  return import("@/features/booking/draft");
}

let storage = memoryStorage();
beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal("window", { sessionStorage: storage });
  for (const slug of ["glow", "other"]) {
    finishDraft(slug, "");
    forgetBooked(slug);
  }
});

describe("newToken", () => {
  it("makes links nobody can guess, in the form the database accepts", () => {
    const tokens = Array.from({ length: 50 }, newToken);
    expect(new Set(tokens).size).toBe(50);
    for (const token of tokens) expect(bookingTokenSchema.safeParse(token).success).toBe(true);
  });
});

describe("a booking in progress", () => {
  it("keeps what was typed, and the same token, through a reload", async () => {
    saveContact("glow", contact);
    const before = getDraft("glow");
    const { getDraft: after } = await reload();
    expect(after("glow")).toEqual(before);
    expect(before.contact).toEqual(contact);
  });

  it("is separate for each salon", () => {
    saveContact("glow", contact);
    expect(getDraft("other").contact.name).toBe("");
    expect(getDraft("other").token).not.toBe(getDraft("glow").token);
  });

  it("forgets the person and starts a new token once booked", () => {
    saveContact("glow", contact);
    const { token } = getDraft("glow");
    finishDraft("glow", token);
    expect(storage.items.size).toBe(0);
    expect(getDraft("glow").contact.name).toBe("");
    expect(getDraft("glow").token).not.toBe(token);
  });

  it("remembers what it became for whoever goes back, but not on the device", async () => {
    const { token } = getDraft("glow");
    expect(getBooked("glow")).toBeNull();
    finishDraft("glow", token);
    expect(getBooked("glow")).toBe(token);
    expect(getBooked("other")).toBeNull();
    const { getBooked: after } = await reload();
    expect(after("glow")).toBeNull();
  });

  it("starts over when what was stored can't be read", async () => {
    saveContact("glow", contact);
    for (const key of storage.items.keys()) storage.items.set(key, '{"token":"short"}');
    const { getDraft: after } = await reload();
    expect(bookingTokenSchema.safeParse(after("glow").token).success).toBe(true);
    expect(after("glow").contact.name).toBe("");
  });

  it("still works where storage is blocked", () => {
    vi.stubGlobal("window", {
      get sessionStorage(): Storage {
        throw new DOMException("denied", "SecurityError");
      },
    });
    saveContact("blocked", contact);
    expect(getDraft("blocked").contact).toEqual(contact);
    expect(getDraft("blocked").token).toBe(getDraft("blocked").token);
  });
});
