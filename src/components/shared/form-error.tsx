"use client";

import { useEffect, useRef } from "react";
import { CircleAlert } from "lucide-react";

import { cn } from "@/lib/utils";

type FormErrorProps = {
  /**
   * What went wrong with the whole form. Focus moves here each time a new
   * one arrives, so a refusal at the bottom of a long form isn't missed; pass
   * a fresh object for a repeat of the same message to be announced again.
   */
  error: { message?: string } | null | undefined;
  /** Ways out, such as a button to try again. */
  children?: React.ReactNode;
  className?: string;
};

export function FormError({ error, children, className }: FormErrorProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error?.message) ref.current?.focus();
  }, [error]);

  if (!error?.message) return null;
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className={cn(
        "flex gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive outline-none focus-visible:ring-3 focus-visible:ring-destructive/30",
        className
      )}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <p>{error.message}</p>
        {children}
      </div>
    </div>
  );
}
