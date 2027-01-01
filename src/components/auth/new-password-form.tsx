"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck } from "lucide-react";
import { useForm } from "react-hook-form";

import { AuthCard } from "@/components/auth/auth-card";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button, ButtonLink } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setNewPassword } from "@/features/auth/actions";
import { attempt } from "@/lib/attempt";
import { newPasswordSchema, type NewPasswordValues } from "@/lib/validations/auth";

export function NewPasswordForm({
  token,
  account,
}: {
  /** From the link in the email. Checked when the new password is sent. */
  token?: string;
  /** Whose password it is, when there's no token to say so. */
  account?: string;
}) {
  const [pending, startTransition] = useTransition();
  // The link works once, even if the first password that comes with it won't do.
  const [link, setLink] = useState(token);
  const [step, setStep] = useState<"choose" | "expired" | "done">(
    token || account ? "choose" : "expired"
  );
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<NewPasswordValues>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: "" },
  });

  function onSubmit(values: NewPasswordValues) {
    startTransition(async () => {
      const result = await attempt(setNewPassword({ ...values, token: link }));
      if (result.verified) setLink(undefined);
      if (result.error) setError("root", { message: result.error });
      else setStep(result.done ? "done" : "expired");
    });
  }

  if (step === "expired") {
    return (
      <AuthCard
        answer
        title="This link no longer works"
        description="It has expired or was already used. Your password is still what it was."
      >
        <ButtonLink href="/forgot-password" className="w-full">
          Get a new link
        </ButtonLink>
      </AuthCard>
    );
  }

  if (step === "done") {
    return (
      <AuthCard
        answer
        icon={CircleCheck}
        title="Your password is changed"
        description="You're signed in here, and signed out everywhere else."
      >
        <ButtonLink href="/dashboard" className="w-full">
          Go to your dashboard
        </ButtonLink>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      description={
        account ? `For ${account}.` : "It replaces the one you have as soon as you save it."
      }
    >
      <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate aria-busy={pending}>
        <FieldGroup>
          <FormField
            label="New password"
            hint="At least 8 characters. A few words together are easy to remember and hard to guess."
            error={errors.password}
          >
            {(field) => (
              <Input
                {...field}
                type="password"
                autoComplete="new-password"
                {...register("password")}
              />
            )}
          </FormField>
          <FormError error={errors.root} />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Saving…" : "Save password"}
          </Button>
        </FieldGroup>
      </form>
    </AuthCard>
  );
}
