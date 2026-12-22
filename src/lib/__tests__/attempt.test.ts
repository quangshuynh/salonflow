import { redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { attempt, UNREACHABLE } from "@/lib/attempt";

type Result = { error?: string; id?: string };

describe("attempt", () => {
  it("hands back what the action answered", async () => {
    const saved: Result = { id: "1" };
    expect(await attempt(Promise.resolve(saved))).toBe(saved);
  });

  it("turns a request that never arrived into an error to show", async () => {
    const lost: Promise<Result> = Promise.reject(new TypeError("Failed to fetch"));
    expect(await attempt(lost)).toEqual({ error: UNREACHABLE });
  });

  it("lets a redirect through, since that is how the action finished", async () => {
    const moved = (async (): Promise<Result> => redirect("/customers"))();
    await expect(attempt(moved)).rejects.toThrow("NEXT_REDIRECT");
  });
});
