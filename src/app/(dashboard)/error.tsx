"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { LoadError, type BoundaryProps } from "@/components/shared/load-error";
import { getActiveNavItem } from "@/lib/constants";

/** "Couldn't load customers", but "couldn't load the calendar". */
const THE = ["dashboard", "calendar"];

/** Catches failures in any dashboard page, so the rest of the app stays usable. */
export default function DashboardError({ error, unstable_retry }: BoundaryProps) {
  const title = getActiveNavItem(usePathname())?.title.toLowerCase();
  const page = title && THE.includes(title) ? `the ${title}` : title;
  useEffect(() => console.error(error), [error]);
  return (
    <LoadError
      error={error}
      retry={unstable_retry}
      title={page && `Couldn't load ${page}`}
    />
  );
}
