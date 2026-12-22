import Link from "next/link";
import { redirect } from "next/navigation";

import { BrandLogo } from "@/components/shared/brand-logo";
import { HOME } from "@/features/auth/paths";
import { getSupabaseEnv } from "@/lib/db/env";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The demo has no accounts: there is nothing to sign in to.
  if (!getSupabaseEnv()) redirect(HOME);

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 px-4 py-12 sm:px-6">
      {/*
        At this size the logo's own wordmark is legible, so it stands alone
        rather than repeating the product name beside it.
      */}
      <header>
        <Link
          href="/"
          aria-label="SalonFlow home"
          className="block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <BrandLogo size={64} decorative className="rounded-xl" />
        </Link>
      </header>
      <main className="w-full max-w-sm">{children}</main>
    </div>
  );
}
