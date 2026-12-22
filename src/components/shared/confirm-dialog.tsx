"use client";

import { useRef, useState, useTransition } from "react";

import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { attempt } from "@/lib/attempt";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  /** What the way out is called, for when "Cancel" would be ambiguous. */
  dismissLabel?: string;
  /** "touch" on the public pages, which are mostly used with a thumb. */
  size?: "default" | "touch";
  /**
   * Where focus goes once it's confirmed, for when that takes away the button
   * that opened this. Left alone, or without it, focus goes back there.
   */
  focusAfter?: React.RefObject<HTMLElement | null>;
  onConfirm: () => Promise<{ error?: string }>;
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Delete",
  dismissLabel = "Cancel",
  size = "default",
  focusAfter,
  onConfirm,
}: ConfirmDialogProps) {
  const confirmed = useRef(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<{ message: string } | null>(null);

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      const result = await attempt(onConfirm());
      if (result?.error) {
        setError({ message: result.error });
        return;
      }
      confirmed.current = true;
      onOpenChange(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="sm:max-w-md"
        finalFocus={() => {
          const target = confirmed.current && focusAfter?.current;
          confirmed.current = false;
          return target || true;
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <FormError error={error} />
        <DialogFooter className="mt-4">
          <DialogClose render={<Button variant="outline" size={size} />}>
            {dismissLabel}
          </DialogClose>
          <Button
            variant="destructive"
            size={size}
            disabled={pending}
            onClick={handleConfirm}
          >
            {pending ? "Working…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
