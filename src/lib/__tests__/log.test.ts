import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { logFailure } from "@/lib/log";

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

function logged(error: unknown): string {
  logFailure("booking", "create", error);
  return JSON.stringify(vi.mocked(console.error).mock.calls.at(-1));
}

describe("logging a failure", () => {
  it("keeps what is needed to find the cause", () => {
    const line = logged({ code: "23505", message: 'duplicate key value violates unique constraint "businesses_slug_key"' });
    expect(line).toMatch(/\[booking\] create failed/);
    expect(line).toMatch(/23505/);
    expect(line).toMatch(/businesses_slug_key/);
  });

  it("never repeats who it was about", () => {
    const line = logged({
      code: "22P02",
      message:
        "bad input: Grace.Hopper+salon@example.co.uk, (555) 010-0199, live_token_0123456789012345678901234567890123",
      details: "Key (email)=(grace@example.com) already exists.",
      hint: "Call Grace",
    });
    expect(line).not.toMatch(/hopper|grace|example\.co|0199|live_token/i);
  });

  it.each([
    ["an ordinary error", new TypeError("fetch failed"), /TypeError.*fetch failed|fetch failed.*TypeError/],
    ["a bare string", "boom", /boom/],
    ["nothing at all", undefined, /unknown/i],
  ])("copes with %s", (_, error, expected) => {
    expect(logged(error)).toMatch(expected);
  });

  it("keeps ids and dates, which identify a record but not a person", () => {
    const line = logged({
      code: "X",
      message: "row a1111111-1111-4111-8111-111111111111 at 2026-06-16T20:00:00Z took 1200 ms",
    });
    expect(line).toMatch(/a1111111-1111-4111-8111-111111111111/);
    expect(line).toMatch(/2026-06-16T20:00:00Z/);
  });
});
