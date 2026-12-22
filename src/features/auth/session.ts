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
