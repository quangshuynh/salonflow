"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";

const never = () => () => {};

/** The address of the booking page, ready to paste into a profile or a text. */
export function BookingLink({ path }: { path: string }) {
  const origin = useSyncExternalStore(
    never,
    () => window.location.origin,
    () => ""
  );
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(origin + path);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium break-all">{origin.replace(/^https?:\/\//, "") + path}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={copy}>
          {copied === "yes" ? (
            <Check data-icon="inline-start" />
          ) : (
            <Copy data-icon="inline-start" />
          )}
          Copy link
        </Button>
        <Button
          variant="outline"
          nativeButton={false}
          render={<a href={path} target="_blank" rel="noreferrer" />}
        >
          <ExternalLink data-icon="inline-start" />
          Open<span className="sr-only"> in a new tab</span>
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {copied === "yes" && "Copied"}
          {copied === "failed" && "Couldn't copy it. Select the address above instead."}
        </span>
      </div>
    </div>
  );
}
