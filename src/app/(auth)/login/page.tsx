import type { Metadata } from "next";

import { LoginForm } from "@/components/auth/login-form";
import { first, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { next, link } = await searchParams;
  return (
    <LoginForm
      next={first(next)}
      notice={
        first(link) === "expired"
          ? "That link has expired or was already used. Try signing in, or reset your password."
          : undefined
      }
    />
  );
}
