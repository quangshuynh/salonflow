import type { Metadata } from "next";

import { LoginForm } from "@/components/auth/login-form";
import { NobodySignedIn } from "@/components/layout/signed-in-elsewhere";
import { first, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Sign in" };

/** What became of a link in an email, by what its page says when it leads here. */
const NOTICES = new Map([
  ["confirmed", "Your address is confirmed. Sign in to set up your salon."],
  ["expired", "That link has expired or was already used. Try signing in, or reset your password."],
]);

export default async function LoginPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { next, link } = await searchParams;
  return (
    <>
      <NobodySignedIn />
      <LoginForm next={first(next)} notice={NOTICES.get(first(link) ?? "")} />
    </>
  );
}
