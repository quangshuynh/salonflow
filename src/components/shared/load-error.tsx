"use client";

import { RotateCw, TriangleAlert } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

/** What went wrong stays in the server's log; this finds it there. */
export function Reference({ error, className }: { error: unknown; className?: string }) {
  if (!(error instanceof Error) || !("digest" in error)) return null;
  return <p className={className}>Reference for support: {String(error.digest)}</p>;
}

/**
 * Shown in place of whatever couldn't be loaded. A failed read never falls
 * back to empty lists or sample data, so this is what people see instead.
 */
export function LoadError({
  error,
  retry,
  title = "Couldn't load this page",
  className,
}: {
  error: unknown;
  retry: () => void;
  title?: string;
  className?: string;
}) {
  return (
    <div role="alert">
      <EmptyState
        icon={TriangleAlert}
        title={title}
        description="Nothing has been lost. Try again, and check your connection if it keeps happening."
        className={className}
      >
        <Button variant="outline" className="mt-2" onClick={retry}>
          <RotateCw data-icon="inline-start" />
          Try again
        </Button>
        <Reference error={error} className="text-xs text-muted-foreground" />
      </EmptyState>
    </div>
  );
}
