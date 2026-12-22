import type { PostgrestError } from "@supabase/supabase-js";

type Page<Row> = {
  data: Row[] | null;
  error: PostgrestError | null;
  count: number | null;
};

const PAGE_SIZE = 1000;

/**
 * Reads every row a query matches. The API caps how many it returns at once
 * (1,000 on Supabase unless configured otherwise) and doesn't say when it
 * has cut the list short, so a busy salon would quietly lose appointments.
 *
 * The query must ask for `count: "exact"` and have a stable order.
 */
export async function readAllRows<Row>(
  page: (from: number, to: number) => PromiseLike<Page<Row>>
): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error, count } = await page(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data?.length || rows.length >= (count ?? 0)) return rows;
  }
}
