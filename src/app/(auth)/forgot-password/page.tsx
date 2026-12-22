import type { Metadata } from "next";

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { first, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Reset your password" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { link } = await searchParams;
  return (
    <ForgotPasswordForm
      notice={
        first(link) === "expired"
          ? "That link has expired, was already used, or was opened in a different browser. We'll email you a new one."
          : undefined
      }
    />
  );
}
