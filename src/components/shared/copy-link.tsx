"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Copies the full address of a page on this site. */
export function CopyLink({
  path,
  size,
  children = "Copy link",
}: {
  path: string;
  size?: React.ComponentProps<typeof Button>["size"];
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <>
      <Button variant="outline" size={size} onClick={copy}>
        {copied === "yes" ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
        {children}
      </Button>
      <span role="status" className="text-sm text-muted-foreground">
        {copied === "yes" && "Copied"}
        {copied === "failed" && "Couldn't copy it. Copy the address from the address bar instead."}
      </span>
    </>
  );
}
