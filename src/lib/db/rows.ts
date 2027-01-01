import type { PostgrestError } from "@supabase/supabase-js";

type Page<Row> = {
  data: Row[] | null;
  error: PostgrestError | null;
  count: number | null;
};

const MOST_AT_ONCE = 1000;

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
    const { data, error, count } = await page(rows.length, rows.length + MOST_AT_ONCE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data?.length || rows.length >= (count ?? 0)) return rows;
  }
}

/** What the API answers for a page that starts after the last row. */
const PAST_THE_END = "PGRST103";

export type ListPage<Row> = {
  rows: Row[];
  /** How many there are on all pages together. */
  total: number;
  /** The page this is, from 1. */
  page: number;
};

/** The last page there is, or the one asked for if it comes before that. */
function nearestPage(asked: number, total: number, size: number): number {
  return Math.min(Math.max(asked, 1), Math.max(Math.ceil(total / size), 1));
}

/**
 * One page of a list. An address may ask for a page that isn't there any
 * more, or never was; the last one is an answer, "nothing matches" is not.
 * The query must ask for `count: "exact"`.
 */
export async function readPage<Row>(
  asked: number,
  size: number,
  read: (from: number, to: number) => PromiseLike<Page<Row>>
): Promise<ListPage<Row>> {
  const at = (page: number) => read((page - 1) * size, page * size - 1);
  let page = Math.max(asked, 1);
  let answer = await at(page);
  if (answer.error?.code === PAST_THE_END) {
    // The refusal doesn't say how many there are, and the first page does.
    answer = await at(1);
    page = nearestPage(asked, answer.count ?? 0, size);
    if (page > 1) answer = await at(page);
  }
  if (answer.error) throw answer.error;
  return { rows: answer.data ?? [], total: answer.count ?? 0, page };
}

/** The same for a list that is all there already. */
export function pageOf<Row>(all: Row[], asked: number, size: number): ListPage<Row> {
  const page = nearestPage(asked, all.length, size);
  return { rows: all.slice((page - 1) * size, page * size), total: all.length, page };
}
