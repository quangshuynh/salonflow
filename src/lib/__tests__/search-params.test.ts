import { describe, expect, it } from "vitest";

import { dateParam, hrefWith, oneOf, pageNumber, text } from "@/lib/search-params";

describe("hrefWith", () => {
  it("changes what it is told to and keeps the rest", () => {
    expect(hrefWith("/appointments", { q: "lee", status: "pending" }, { status: "confirmed" })).toBe(
      "/appointments?q=lee&status=confirmed"
    );
  });

  it("drops what is empty, so the plain address stays plain", () => {
    expect(hrefWith("/appointments", { q: "lee", when: undefined }, { q: "" })).toBe(
      "/appointments"
    );
    expect(hrefWith("/appointments", { q: "lee" }, { q: null })).toBe("/appointments");
  });

  it("goes back to the first page when the question changes, but not when paging", () => {
    const current = { q: "lee", page: "3" };
    expect(hrefWith("/customers", current, { q: "li" })).toBe("/customers?q=li");
    expect(hrefWith("/customers", current, { page: "4" })).toBe("/customers?q=lee&page=4");
  });

  it("escapes what people type", () => {
    expect(hrefWith("/customers", {}, { q: "a&b=c d" })).toBe("/customers?q=a%26b%3Dc+d");
  });
});

describe("reading parameters", () => {
  it("takes only what it knows", () => {
    expect(oneOf("past", ["upcoming", "past"], "upcoming")).toBe("past");
    expect(oneOf("later", ["upcoming", "past"], "upcoming")).toBe("upcoming");
    expect(oneOf(["past", "upcoming"], ["upcoming", "past"], "upcoming")).toBe("past");
    expect(oneOf(undefined, ["pending"], null)).toBeNull();
  });

  it("never asks for page nought, or page banana", () => {
    expect(pageNumber("3")).toBe(3);
    for (const value of ["0", "-1", "banana", "1.5", "", undefined, "99999999999"]) {
      expect(pageNumber(value)).toBe(1);
    }
  });

  it("takes real dates from about now, and nothing else", () => {
    expect(dateParam("2026-02-28")).toBe("2026-02-28");
    for (const value of ["2026-02-30", "0026-02-03", "20260228", "tomorrow", "", undefined]) {
      expect(dateParam(value)).toBeNull();
    }
  });

  it("trims and limits text", () => {
    expect(text("  lee ")).toBe("lee");
    expect(text("x".repeat(500))).toHaveLength(100);
    expect(text(undefined)).toBe("");
  });
});
