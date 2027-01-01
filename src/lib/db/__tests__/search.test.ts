import { describe, expect, it } from "vitest";

import { customerFilter, matchesCustomer } from "@/lib/db/search";

describe("customerFilter", () => {
  it("looks for the text anywhere in a name, email or phone number", () => {
    expect(customerFilter(" chen ")).toBe(
      'name.ilike."%chen%",email.ilike."%chen%",phone.ilike."%chen%"'
    );
  });

  it("filters nothing when there is nothing to look for", () => {
    expect(customerFilter("   ")).toBeNull();
  });

  it("treats wildcards as ordinary characters", () => {
    // LIKE's own escapes, then a second backslash for the quoted value.
    expect(customerFilter("50%_a")).toContain(String.raw`name.ilike."%50\\%\\_a%"`);
  });

  it("can't be broken out of with the filter's own punctuation", () => {
    expect(customerFilter('x",id.not.is.null,name.eq."')).toContain(
      String.raw`name.ilike."%x\",id.not.is.null,name.eq.\"%"`
    );
    expect(customerFilter("\\")).toContain(String.raw`name.ilike."%\\\\%"`);
  });

  it("goes by the digits of a phone number, however either was written", () => {
    expect(customerFilter("555.010")).toContain(
      ',phone.match."5[^0-9]*5[^0-9]*5[^0-9]*0[^0-9]*1[^0-9]*0"'
    );
    // Not a phone number, or too little of one to mean anything.
    for (const text of ["studio 54", "55", "(-)"]) {
      expect(customerFilter(text)).not.toContain("match");
    }
  });
});

describe("matchesCustomer", () => {
  const emily = { name: "Emily Chen", email: "emily@example.com", phone: "(555) 010-4411" };

  it("gives the demo the same behaviour without a database", () => {
    for (const text of ["CHEN", "", " emily@", "(555) 0", "5550104411", "555-010.44", "010 44"]) {
      expect(matchesCustomer(text, emily), text).toBe(true);
    }
    for (const text of ["%", "chen 5", "5550104412", "4411 555"]) {
      expect(matchesCustomer(text, emily), text).toBe(false);
    }
  });
});
