"use client";

import { RotateCw, TriangleAlert } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

/** What every error boundary gets. `reset` alone wouldn't fetch anything again. */
export type BoundaryProps = {
  error: Error & { digest?: string };
  unstable_retry: () => void;
};

/**
 * Shown in place of whatever couldn't be loaded. A failed read never falls
 * back to empty lists or sample data, so this is what people see instead.
 * What went wrong stays in the server's log; the reference finds it there.
 */
export function LoadError({
  error,
  retry,
  title = "Couldn't load this page",
  className,
}: {
  error: BoundaryProps["error"];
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
        {error.digest && (
          <p className="text-xs text-muted-foreground">Reference for support: {error.digest}</p>
        )}
      </EmptyState>
    </div>
  );
}
