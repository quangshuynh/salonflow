import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

import { HOME, isForStrangers, needsSignIn } from "@/features/auth/paths";
import { getSignedIn } from "@/features/auth/session";
import { privateCookie } from "@/lib/cookies";
import { getSupabaseEnv } from "@/lib/db/env";
import { logFailure } from "@/lib/log";

/**
 * Refreshes the Supabase auth session on every request and enforces
 * auth-based redirects (Next 16 renamed `middleware` to `proxy`).
 * Server Components can't write cookies, so expired sessions must be
 * refreshed here, before rendering.
 *
 * Without Supabase credentials this is a no-op, so the demo keeps working
 * with zero environment setup.
 */
export async function proxy(request: NextRequest) {
  const env = getSupabaseEnv();
  if (!env) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  let noStore: [name: string, value: string][] = [];

  const supabase = createServerClient(env.url, env.key, {
    cookieOptions: privateCookie(request.headers),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
        // These keep the answer, and the session in it, out of shared caches.
        noStore = Object.entries(headers);
        noStore.forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  let user: Awaited<ReturnType<typeof getSignedIn>>;
  try {
    user = await getSignedIn(supabase);
  } catch (error) {
    // The page asks again, and says so if it gets no answer either. Until
    // then the browser keeps its session, whatever the client made of it.
    logFailure("auth", "check session", error);
    return NextResponse.next();
  }

  /** Takes a renewed session along: the old one can't be renewed twice. */
  const goTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    noStore.forEach(([name, value]) => redirect.headers.set(name, value));
    return redirect;
  };

  const { pathname, search } = request.nextUrl;
  if (!user && needsSignIn(pathname)) {
    const worthReturningTo = request.method === "GET" && pathname !== HOME;
    return goTo(
      worthReturningTo ? `/login?next=${encodeURIComponent(pathname + search)}` : "/login"
    );
  }
  if (user && isForStrangers(pathname)) return goTo(HOME);
  return response;
}

export const config = {
  // Skip static assets and images; run everywhere else.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
