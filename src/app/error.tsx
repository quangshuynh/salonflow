"use client";

import { useEffect } from "react";

import { LoadError, type BoundaryProps } from "@/components/shared/load-error";

/** For failures outside the dashboard's pages, its own layout included. */
export default function AppError({ error, unstable_retry }: BoundaryProps) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="flex min-h-svh flex-col items-center justify-center p-4">
      <LoadError error={error} retry={unstable_retry} className="max-w-lg" />
    </main>
  );
}
