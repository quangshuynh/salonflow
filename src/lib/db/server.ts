import { cookies, headers } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient as connect } from "@supabase/supabase-js";

import { privateCookie } from "@/lib/cookies";
import { requireSupabaseEnv } from "@/lib/db/env";

/**
 * Supabase client for Server Components, Server Actions, and Route
 * Handlers. Creates a fresh client per request — never cache it in a
 * module-level variable, or requests will leak each other's sessions.
 */
export async function createClient() {
  const { url, key } = requireSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookieOptions: privateCookie(await headers()),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // Safe to ignore: the proxy refreshes sessions before render.
        }
      },
    },
  });
}

/** The pieces a session is kept in, and what is kept while asking for one. */
const SESSION = /^sb-.+-auth-token(\.\d+|-code-verifier)?$/;

/** Signs this browser out without asking anybody. */
export async function forgetSession(): Promise<void> {
  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (SESSION.test(name)) cookieStore.delete(name);
  }
}

/** A client that signs this browser neither in nor out, whatever it is asked. */
export function createDetachedClient() {
  const { url, key } = requireSupabaseEnv();
  return connect(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
