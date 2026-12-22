import { describe, expect, it } from "vitest";

import { groupServicesByCategory } from "@/features/services/helpers";
import { service } from "@/test/fixtures";

const services = [
  service({ id: "nails-1", name: "Gel Manicure", category: "nails" }),
  service({ id: "hair-1", name: "Haircut", category: "hair" }),
  service({ id: "hair-2", name: "Blowout", category: "hair" }),
];

describe("groupServicesByCategory", () => {
  it("groups services in the configured display order", () => {
    expect(groupServicesByCategory(services).map(({ category }) => category)).toEqual([
      "hair",
      "nails",
    ]);
  });

  it("keeps services within their category and preserves their input order", () => {
    const [hair] = groupServicesByCategory(services);

    expect(hair.services.map(({ id }) => id)).toEqual(["hair-1", "hair-2"]);
  });

  it("uses display labels and omits categories with no services", () => {
    expect(groupServicesByCategory(services)).toMatchObject([
      { category: "hair", label: "Hair" },
      { category: "nails", label: "Nails" },
    ]);
  });
});
