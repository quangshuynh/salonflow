import type { SupabaseClient, User } from "@supabase/supabase-js";

type Auth = Pick<SupabaseClient, "auth">;

/**
 * Who is signed in, or null for nobody. Not being able to find out is
 * neither, and throws: a minute's trouble with the sign-in service would
 * otherwise look like everybody having signed out.
 */
export async function getSignedIn({ auth }: Auth): Promise<User | null> {
  const { data, error } = await auth.getUser();
  if (!error) return data.user;
  // A session that is over gets refused. Being asked too often isn't that.
  const { status = 500 } = error;
  if (status >= 400 && status < 500 && status !== 429) return null;
  throw error;
}

/** How a session begins with a link to choose a new password. */
const BY_LINK = new Set(["otp", "recovery", "magiclink"]);
const TIME_TO_CHOOSE_S = 15 * 60;

/**
 * Whoever has just opened a link to choose a new password in this browser.
 * Being signed in isn't enough to choose one without the old: so is anybody
 * who sits down at the salon's computer.
 */
export async function getChoosingPassword({ auth }: Auth): Promise<{ email?: string } | null> {
  const { data } = await auth.getClaims();
  const openedLink = data?.claims.amr?.some(
    (entry) =>
      typeof entry === "object" &&
      BY_LINK.has(entry.method) &&
      Date.now() / 1000 - entry.timestamp < TIME_TO_CHOOSE_S
  );
  return data && openedLink ? { email: data.claims.email } : null;
}
