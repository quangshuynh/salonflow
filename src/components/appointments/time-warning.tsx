import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { TimeWarning } from "@/features/appointments/conflicts";

/**
 * Says what is in the way and lets the salon go ahead regardless: they know
 * whether two customers can overlap, or whether someone will stay late.
 */
export function TimeWarningNotice({
  warning,
  advice = "Pick another time, or go ahead anyway.",
  confirmLabel,
  pending,
  onConfirm,
}: {
  warning: TimeWarning;
  advice?: string;
  confirmLabel: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex gap-2 rounded-lg bg-amber-100 px-3 py-2.5 text-sm text-amber-950 dark:bg-amber-400/15 dark:text-amber-100"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <p>
          {warning.message} {advice}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={onConfirm}
          className="border-amber-900/20 bg-transparent hover:bg-amber-950/10 dark:border-amber-100/20 dark:bg-transparent dark:hover:bg-amber-100/10"
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
