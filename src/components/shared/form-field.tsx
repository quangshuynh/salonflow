"use client";

import { useId } from "react";

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** What ties a control to its label, hint and error. */
export type FieldControl = {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

type FormFieldProps = {
  label: React.ReactNode;
  /** Help that is worth reading before filling the field in. */
  hint?: React.ReactNode;
  error?: { message?: string };
  optional?: boolean;
  /** Something small beside the label. The keyboard gets to it after the control. */
  action?: React.ReactNode;
  className?: string;
  children: (control: FieldControl) => React.ReactNode;
};

/**
 * One labelled control. The hint and the error are part of how a screen
 * reader describes it, not just text that happens to be nearby.
 */
export function FormField({
  label,
  hint,
  error,
  optional,
  action,
  className,
  children,
}: FormFieldProps) {
  const id = useId();
  const message = error?.message;
  const describedBy = [hint && `${id}-hint`, message && `${id}-error`].filter(Boolean).join(" ");

  return (
    <Field className={cn("relative", className)} data-invalid={message ? true : undefined}>
      <div className="flex min-h-5 items-center">
        <FieldLabel htmlFor={id}>
          {label}
          {optional && <span className="font-normal text-muted-foreground">Optional</span>}
        </FieldLabel>
      </div>
      {children({
        id,
        "aria-invalid": message ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      <FieldError id={`${id}-error`} errors={error && [error]} />
      {action && (
        <div className="absolute top-0 right-0 flex h-5 w-auto! items-center">{action}</div>
      )}
    </Field>
  );
}
