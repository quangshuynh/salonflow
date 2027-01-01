"use client";

import { useSyncExternalStore } from "react";
import { ExternalLink } from "lucide-react";

import { CopyLink } from "@/components/shared/copy-link";
import { buttonVariants } from "@/components/ui/button";

const never = () => () => {};

/** The address of the booking page, ready to paste into a profile or a text. */
export function BookingLink({ path }: { path: string }) {
  const host = useSyncExternalStore(
    never,
    () => window.location.host,
    () => ""
  );

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium break-all">{host + path}</p>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={path}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: "outline" })}
        >
          <ExternalLink data-icon="inline-start" />
          Open<span className="sr-only"> in a new tab</span>
        </a>
        <CopyLink path={path} />
      </div>
    </div>
  );
}
