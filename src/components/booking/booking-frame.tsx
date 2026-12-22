import Link from "next/link";

import { textLink } from "@/components/booking/text-link";
import type { BrandColor } from "@/features/booking/types";
import { APP_NAME } from "@/lib/constants";

/** Where the made-up salon's own side of a page is, for people trying it out. */
export type DemoLink = { href: string; label: string };

/** What surrounds every page a salon's customers see. The salon comes first. */
export function BookingFrame({
  brand,
  demo,
  children,
}: {
  brand?: BrandColor;
  /** Set for the made-up salon, which has to say that it is. */
  demo: DemoLink | null;
  children: React.ReactNode;
}) {
  return (
    <div data-brand={brand} className="flex min-h-svh flex-col">
      {demo && (
        <aside
          aria-label="About this demo"
          className="border-b bg-muted px-4 py-2.5 text-center text-sm text-pretty"
        >
          This salon is made up, and what you book is kept in this browser only.{" "}
          <Link href={demo.href} className={textLink}>
            {demo.label}
          </Link>
        </aside>
      )}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 lg:py-12">{children}</main>
      <footer className="border-t">
        <p className="mx-auto w-full max-w-5xl px-4 py-5 text-sm text-muted-foreground sm:px-6">
          Online booking by{" "}
          <Link href="/" className={textLink}>
            {APP_NAME}
          </Link>
        </p>
      </footer>
    </div>
  );
}

/** A page with nothing to show but a sentence or two about why. */
export function BookingMessage({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <BookingFrame demo={null}>
      <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{title}</h1>
      <div className="mt-3 flex max-w-prose flex-col items-start gap-4 text-pretty text-muted-foreground">
        {children}
      </div>
    </BookingFrame>
  );
}
