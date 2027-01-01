"use client";

import { useEffect } from "react";
import type { ErrorInfo } from "next/error";
import { usePathname } from "next/navigation";

import { LoadError } from "@/components/shared/load-error";
import { getActiveNavItem } from "@/lib/constants";

/** "Couldn't load customers", but "couldn't load the calendar". */
const THE = ["dashboard", "calendar"];

/** Catches failures in any dashboard page, so the rest of the app stays usable. */
export default function DashboardError({ error, retry }: ErrorInfo) {
  const title = getActiveNavItem(usePathname())?.title.toLowerCase();
  const page = title && THE.includes(title) ? `the ${title}` : title;
  useEffect(() => console.error(error), [error]);
  return <LoadError error={error} retry={retry} title={page && `Couldn't load ${page}`} />;
}
