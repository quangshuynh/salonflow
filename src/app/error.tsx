"use client";

import { useEffect } from "react";
import type { ErrorInfo } from "next/error";

import { LoadError } from "@/components/shared/load-error";

/** For failures outside the dashboard's pages, its own layout included. */
export default function AppError({ error, retry }: ErrorInfo) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="flex min-h-svh flex-col items-center justify-center p-4">
      <LoadError error={error} retry={retry} className="max-w-lg" />
    </main>
  );
}
