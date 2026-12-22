import Link from "next/link";

/** On every page while the salon is closing, so that it can't pass unnoticed. */
export function ClosingNotice({ lastDay }: { lastDay: string }) {
  return (
    <p className="border-b border-amber-600/40 bg-amber-50 px-4 py-2 text-sm text-pretty text-amber-950 lg:px-6 dark:border-amber-300/25 dark:bg-amber-950/40 dark:text-amber-100">
      This salon is closing. Everything in it can be deleted from {lastDay}.{" "}
      <Link
        href="/settings#close"
        className="font-medium underline underline-offset-4 outline-none focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        Keep it open
      </Link>
    </p>
  );
}
