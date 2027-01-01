import type { Metadata } from "next";

import { NewPasswordForm } from "@/components/auth/new-password-form";
import { getChoosingPassword } from "@/features/auth/session";
import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
import { first, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = {
  title: "Choose a new password",
  // The address can hold a link that works once, and is nobody else's business.
  referrer: "no-referrer",
  robots: { index: false },
};

async function choosing(): Promise<string | undefined> {
  if (!getSupabaseEnv()) return undefined;
  return (await getChoosingPassword(await createClient()))?.email;
}

export default async function NewPasswordPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const token = first((await searchParams).token);
  return <NewPasswordForm token={token} account={token ? undefined : await choosing()} />;
}
