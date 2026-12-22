"use server";

import { revalidatePath } from "next/cache";

import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
import { logFailure } from "@/lib/log";

export type ActionResult = { error?: string };

const DEMO = "Demo mode: this salon isn't real, so it can't be closed.";

/** Every page says that a salon is closing. */
function refresh() {
  revalidatePath("/", "layout");
}

/**
 * Stops online booking and starts the wait before the salon can be deleted.
 * Which salon is up to the database, never the request.
 */
export async function closeAccount(typedName: string): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("close_account", { p_name: String(typedName) });
    if (error?.message === "wrong_name") {
      return { error: "That isn't your salon's name. Type it as it appears above." };
    }
    if (error) throw error;
  } catch (error) {
    logFailure("account", "close", error);
    return { error: "Couldn't close your salon. Nothing has changed. Try again." };
  }
  refresh();
  return {};
}

export async function keepAccount(): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("keep_account");
    if (error) throw error;
  } catch (error) {
    logFailure("account", "keep", error);
    return { error: "Couldn't keep your salon open. It's still closing. Try again." };
  }
  refresh();
  return {};
}
