import type { SupabaseClient } from "@supabase/supabase-js";
import { inject } from "vitest";

import { connect, signInAs } from "../../scripts/lib/local-stack.mjs";
import type { Salon } from "./setup";

export type Row = Record<string, unknown> & { id?: string; business_id?: string };

/** An owner, signed in with their own password, and the salon that is theirs. */
export type Owner = { salon: Salon; client: SupabaseClient; businessId: string };

export function stranger(): SupabaseClient {
  return connect(inject("stack"));
}

export async function everyOwner(): Promise<Owner[]> {
  return Promise.all(
    inject("salons").map(async (salon) => {
      const client = await signInAs(inject("stack"), salon);
      const { data } = await client.from("profiles").select("business_id").single();
      return { salon, client, businessId: data!.business_id as string };
    })
  );
}

/** Every row somebody can read in a table, in a stable order. */
export async function readAll(client: SupabaseClient, table: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error, count } = await client
      .from(table)
      .select("*", { count: "exact" })
      .range(rows.length, rows.length + 999);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (rows.length >= count!) {
      return rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    }
  }
}
