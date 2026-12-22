import { describe, expect, it } from "vitest";

import { anyColumnContains, matchesText } from "@/lib/db/search";

describe("anyColumnContains", () => {
  it("looks for the text anywhere in any of the columns", () => {
    expect(anyColumnContains(["name", "email"], " chen ")).toBe(
      'name.ilike."%chen%",email.ilike."%chen%"'
    );
  });

  it("filters nothing when there is nothing to look for", () => {
    expect(anyColumnContains(["name"], "   ")).toBeNull();
  });

  it("treats wildcards as ordinary characters", () => {
    // LIKE's own escapes, then a second backslash for the quoted value.
    expect(anyColumnContains(["name"], "50%_a")).toBe(String.raw`name.ilike."%50\\%\\_a%"`);
  });

  it("can't be broken out of with the filter's own punctuation", () => {
    expect(anyColumnContains(["name"], 'x",id.not.is.null,name.eq."')).toBe(
      String.raw`name.ilike."%x\",id.not.is.null,name.eq.\"%"`
    );
    expect(anyColumnContains(["name"], "\\")).toBe(String.raw`name.ilike."%\\\\%"`);
  });
});

describe("matchesText", () => {
  it("gives the demo the same behaviour without a database", () => {
    expect(matchesText("CHEN", ["Emily Chen", "emily@example.com"])).toBe(true);
    expect(matchesText("", ["Emily Chen"])).toBe(true);
    expect(matchesText("%", ["Emily Chen"])).toBe(false);
  });
});
