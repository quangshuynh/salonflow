import type { Metadata } from "next";

/**
 * Everything under here is one person's booking, opened by whoever has its
 * address. Keep it out of search engines, and out of what other sites are
 * told when somebody follows a link away from it.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function BookingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
