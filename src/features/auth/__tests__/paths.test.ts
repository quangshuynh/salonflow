import { expect, it } from "vitest";

import { afterSignIn } from "@/features/auth/paths";

it("goes back to pages that need signing in", () => {
  for (const path of ["/calendar", "/customers/3f1b?tab=history", "/settings"]) {
    expect(afterSignIn(path)).toBe(path);
  }
});

it("goes to the dashboard rather than anywhere else", () => {
  for (const path of [
    undefined,
    "",
    "calendar",
    "https://evil.example/calendar",
    "//evil.example/calendar",
    "/\\evil.example/calendar",
    "\\\\evil.example/calendar",
    "/\t/evil.example/calendar",
    "javascript:alert(1)",
    "/login?next=/login",
    "/calendar/../login",
    "/calendars",
    ["/calendar", "/staff"],
  ]) {
    expect(afterSignIn(path), String(path)).toBe("/dashboard");
  }
});
