import type { Metadata } from "next";

import { NewPasswordForm } from "@/components/auth/new-password-form";
import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
import { first, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = {
  title: "Choose a new password",
  // The address can hold a link that works once, and is nobody else's business.
  referrer: "no-referrer",
  robots: { index: false },
};

async function signedInAs(): Promise<string | undefined> {
  if (!getSupabaseEnv()) return undefined;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.email;
}

export default async function NewPasswordPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const token = first((await searchParams).token);
  return <NewPasswordForm token={token} account={token ? undefined : await signedInAs()} />;
}
