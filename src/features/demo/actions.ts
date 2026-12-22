"use server";

import { revalidatePath } from "next/cache";

import { clearDemoChanges } from "@/features/demo/store";
import { getSupabaseEnv } from "@/lib/db/env";

/** Puts the demo salon back to how this visitor found it. */
export async function resetDemo(): Promise<{ error?: string }> {
  if (getSupabaseEnv()) return { error: "Only the demo can be reset." };
  await clearDemoChanges();
  revalidatePath("/", "layout");
  return {};
}
