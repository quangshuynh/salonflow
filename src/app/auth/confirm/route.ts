import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";

import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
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
  const token = searchParams.get("token_hash");
  const code = searchParams.get("code");
  const forPassword = searchParams.get("for") === "password";
  const expired = forPassword ? "/forgot-password?link=expired" : "/login?link=expired";
  if (!getSupabaseEnv() || (!token && !code)) redirect(expired);

  const supabase = await createClient();
  const { error } = token
    ? await supabase.auth.verifyOtp({ type: "email", token_hash: token })
    : await supabase.auth.exchangeCodeForSession(code!);
  if (error) logFailure("auth", "open email link", error);
  redirect(error ? expired : forPassword ? "/new-password" : "/dashboard");
}
