import "server-only";

import { cache } from "react";

import { getDemo } from "@/features/demo/store";
import { getSupabaseEnv } from "@/lib/db/env";
import { mapService, type ServiceRow } from "@/lib/db/mappers";
import { createClient } from "@/lib/db/server";
import type { Service } from "@/types";

/** The whole menu by name, services no longer offered included. */
export const getServices = cache(async (): Promise<Service[]> => {
  if (!getSupabaseEnv()) {
    const { services } = await getDemo();
    return [...services].sort((a, b) => a.name.localeCompare(b.name));
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("services")
    .select("*")
    .order("name")
    .order("id");
  if (error) throw error;
  return (data as ServiceRow[]).map(mapService);
});
