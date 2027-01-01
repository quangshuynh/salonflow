/**
 * Reads the Supabase connection env vars. Supports the current
 * `sb_publishable_...` key naming with a fallback to the legacy anon key.
 * Returns null when unconfigured so callers can degrade gracefully.
 *
 * Full `process.env.NEXT_PUBLIC_*` references are required here — Next
 * inlines them statically into client bundles.
 */
export function getSupabaseEnv(): { url: string; key: string } | null {
  const { demo, url, key } = readEnv();
  return !demo && url && key ? { url, key } : null;
}

/**
 * Stops a deployment that is given half of what it needs. It would run as
 * the demo, and a real salon's customers would book with a made-up one.
 */
export function checkSupabaseEnv(): void {
  const { demo, url, key } = readEnv();
  if (demo || Boolean(url) === Boolean(key)) return;
  const missing = url ? "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" : "NEXT_PUBLIC_SUPABASE_URL";
  throw new Error(
    `${missing} isn't set, so Supabase can't be used. Set it as well, or set NEXT_PUBLIC_DEMO_MODE=true to run the demo.`
  );
}

function readEnv() {
  return {
    demo: process.env.NEXT_PUBLIC_DEMO_MODE === "true",
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

export function requireSupabaseEnv(): { url: string; key: string } {
  const env = getSupabaseEnv();
  if (!env) {
    throw new Error(
      "Supabase is not configured. Copy .env.example to .env.local and fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
  }
  return env;
}
