import { describe, expect, it, vi } from "vitest";

import { readAllRows } from "@/lib/db/rows";

/** An API that never returns more than 1,000 rows, as Supabase doesn't. */
function cappedTable(size: number) {
  return vi.fn(async (from: number, to: number) => ({
    data: Array.from({ length: size }, (_, id) => id).slice(from, Math.min(to + 1, from + 1000)),
    error: null,
    count: size,
  }));
}

describe("readAllRows", () => {
  it("reads past the API's row limit", async () => {
    const page = cappedTable(2345);
    const rows = await readAllRows<number>(page);
    expect(rows).toHaveLength(2345);
    expect(new Set(rows).size).toBe(2345);
    expect(page).toHaveBeenCalledTimes(3);
  });

  it("asks once when everything fits", async () => {
    const page = cappedTable(1000);
    expect(await readAllRows<number>(page)).toHaveLength(1000);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it("stops if rows disappear while it reads", async () => {
    const page = vi
      .fn()
      .mockResolvedValueOnce({ data: [1, 2], error: null, count: 5 })
      .mockResolvedValue({ data: [], error: null, count: 2 });
    expect(await readAllRows<number>(page)).toEqual([1, 2]);
  });

  it("fails rather than returning part of the list", async () => {
    const page = vi
      .fn()
      .mockResolvedValueOnce({ data: [1], error: null, count: 2 })
      .mockResolvedValueOnce({ data: null, error: { message: "gone" }, count: null });
    await expect(readAllRows(page)).rejects.toEqual({ message: "gone" });
  });
});
