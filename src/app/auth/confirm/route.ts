import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";

import { getSupabaseEnv } from "@/lib/db/env";
import { createClient, createDetachedClient } from "@/lib/db/server";
import { logFailure } from "@/lib/log";

/**
 * Where the links in our emails about an account come back to.
 *
 * With the templates in supabase/templates, the one to confirm an address
 * brings a token that works in any browser, and the one for a new password
 * doesn't come here at all. Supabase's own templates bring a code instead,
 * which only the browser that asked for the email can use.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  if (searchParams.get("for") === "password") {
    redirect((await openReset(code)) ? "/new-password" : "/forgot-password?link=expired");
  }
  const confirmed = await confirmAddress({ token: searchParams.get("token_hash"), code });
  redirect(`/login?link=${confirmed ? "confirmed" : "expired"}`);
}

/**
 * Confirms an address, and signs nobody in. An account keeps the first
 * password anybody chose for its address, so whoever reads this email has to
 * show that they know it: if an outsider signed up first, the owner is
 * refused, resets it, and that shuts the outsider out.
 */
async function confirmAddress({ token, code }: { token: string | null; code: string | null }) {
  if (!getSupabaseEnv()) return false;
  // A code comes by way of a page of Supabase's that has done it already.
  if (!token) return code !== null;

  const supabase = createDetachedClient();
  const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: token });
  if (error) {
    logFailure("auth", "confirm address", error);
    return false;
  }
  await supabase.auth.signOut({ scope: "local" });
  return true;
}

/** Signs in whoever asked for a new password in this browser, to choose one. */
async function openReset(code: string | null) {
  if (!getSupabaseEnv() || !code) return false;
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) logFailure("auth", "open reset link", error);
  return !error;
}
