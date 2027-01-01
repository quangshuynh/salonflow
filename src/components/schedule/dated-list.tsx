"use client";

import { useRef, useState, useTransition } from "react";
import { X } from "lucide-react";

import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { attempt } from "@/lib/attempt";

type Entry = { id: string; when: string; reason: string | null };

/** Days off or closed days, each of which can be taken back. */
export function DatedList({
  entries,
  emptyLabel,
  removedLabel,
  onRemove,
}: {
  entries: Entry[];
  emptyLabel: string;
  removedLabel: string;
  onRemove: (id: string) => Promise<{ error?: string }>;
}) {
  const toast = useToast();
  const list = useRef<HTMLDivElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<{ message: string } | null>(null);

  function remove({ id, when }: Entry) {
    setError(null);
    startTransition(async () => {
      const result = await attempt(onRemove(id));
      if (result.error) {
        setError({ message: result.error });
        return;
      }
      toast.add({ title: removedLabel, description: when });
      // The row goes, and the button that was pressed with it.
      list.current?.focus();
    });
  }

  return (
    <div ref={list} tabIndex={-1} className="flex flex-col gap-2 outline-none">
      {entries.length === 0 && <p className="text-sm text-muted-foreground">{emptyLabel}</p>}
      <ul className="divide-y rounded-xl border empty:hidden">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-center gap-3 py-2 pr-2 pl-4 text-sm">
            <span className="min-w-0 flex-1">
              <span className="font-medium">{entry.when}</span>
              {entry.reason && (
                <span className="block truncate text-muted-foreground">{entry.reason}</span>
              )}
            </span>
            <Button
              variant="ghost"
              size="icon"
              disabled={pending}
              onClick={() => remove(entry)}
            >
              <X />
              <span className="sr-only">Remove {entry.when}</span>
            </Button>
          </li>
        ))}
      </ul>
      <FormError error={error} />
    </div>
  );
}
