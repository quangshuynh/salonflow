import "server-only";

import { cache } from "react";
import { z } from "zod";

import { getDemo } from "@/features/demo/store";
import { getSupabaseEnv } from "@/lib/db/env";
import {
  mapCustomer,
  type CustomerRow,
  type CustomerStatsRow,
} from "@/lib/db/mappers";
import { readAllRows } from "@/lib/db/rows";
import { anyColumnContains, matchesText } from "@/lib/db/search";
import { createClient } from "@/lib/db/server";
import type { Customer } from "@/types";

export type CustomerPage = {
  customers: Customer[];
  /** How many match in all. */
  total: number;
  pageSize: number;
};

const PAGE_SIZE = 25;

/** One page of customers by name, with what they have spent and when they came. */
export async function searchCustomers({
  text = "",
  page = 1,
  pageSize = PAGE_SIZE,
}: {
  /** Part of a name, email, or phone number. */
  text?: string;
  /** From 1. */
  page?: number;
  pageSize?: number;
} = {}): Promise<CustomerPage> {
  const first = (Math.max(page, 1) - 1) * pageSize;

  if (!getSupabaseEnv()) {
    const { customers } = await getDemo();
    const found = customers
      .filter(({ name, email, phone }) => matchesText(text, [name, email, phone]))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      customers: found.slice(first, first + pageSize),
      total: found.length,
      pageSize,
    };
  }

  const supabase = await createClient();
  let query = supabase.from("customers").select("*", { count: "exact" });
  const filter = anyColumnContains(["name", "email", "phone"], text);
  if (filter) query = query.or(filter);
  const { data, error, count } = await query
    .order("name")
    .order("id")
    .range(first, first + pageSize - 1);
  // PGRST103: asked for a page past the end, after someone else's change.
  if (error && error.code !== "PGRST103") throw error;

  const rows = (data ?? []) as CustomerRow[];
  const stats = await getStats(rows.map(({ id }) => id));
  return {
    customers: rows.map((row) => mapCustomer(row, stats.get(row.id))),
    total: count ?? 0,
    pageSize,
  };
}

/** Everybody, by name. Only for taking the records elsewhere: it can be a lot. */
export async function getAllCustomers(): Promise<Customer[]> {
  if (!getSupabaseEnv()) {
    return (await getDemo()).customers.toSorted((a, b) => a.name.localeCompare(b.name));
  }

  const supabase = await createClient();
  const [rows, stats] = await Promise.all([
    readAllRows<CustomerRow>((first, last) =>
      supabase
        .from("customers")
        .select("*", { count: "exact" })
        .order("name")
        .order("id")
        .range(first, last)
    ),
    readAllRows<CustomerStatsRow>((first, last) =>
      supabase
        .from("customer_stats")
        .select("*", { count: "exact" })
        .order("customer_id")
        .range(first, last)
    ),
  ]);
  const statsOf = new Map(stats.map((row) => [row.customer_id, row]));
  return rows.map((row) => mapCustomer(row, statsOf.get(row.id)));
}

async function getStats(ids: string[]): Promise<Map<string, CustomerStatsRow>> {
  if (ids.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_stats")
    .select("*")
    .in("customer_id", ids);
  if (error) throw error;
  return new Map((data as CustomerStatsRow[]).map((row) => [row.customer_id, row]));
}

export const getCustomerById = cache(async (id: string): Promise<Customer | undefined> => {
  if (!getSupabaseEnv()) {
    return (await getDemo()).customers.find((customer) => customer.id === id);
  }

  // An address can hold anything, and the database would call it an error.
  if (!z.uuid().safeParse(id).success) return undefined;
  const supabase = await createClient();
  const [{ data: row, error }, { data: stats, error: statsError }] = await Promise.all([
    supabase.from("customers").select("*").eq("id", id).maybeSingle(),
    supabase.from("customer_stats").select("*").eq("customer_id", id).maybeSingle(),
  ]);
  if (error) throw error;
  if (statsError) throw statsError;
  if (!row) return undefined;
  return mapCustomer(row as CustomerRow, (stats as CustomerStatsRow) ?? undefined);
});

/** How many people became customers at or after an instant. */
export async function countCustomersSince(since: number): Promise<number> {
  const start = new Date(since).toISOString();
  if (!getSupabaseEnv()) {
    return (await getDemo()).customers.filter(({ createdAt }) => createdAt >= start).length;
  }

  const supabase = await createClient();
  const { count, error } = await supabase
    .from("customers")
    .select("id", { count: "exact", head: true })
    .gte("created_at", start);
  if (error) throw error;
  return count ?? 0;
}
