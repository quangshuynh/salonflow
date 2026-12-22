"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import { useForm } from "react-hook-form";

import { AuthCard } from "@/components/auth/auth-card";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { requestPasswordReset } from "@/features/auth/actions";
import { attempt } from "@/lib/attempt";
import { forgotPasswordSchema, type ForgotPasswordValues } from "@/lib/validations/auth";

export function ForgotPasswordForm({ notice }: { notice?: string }) {
  const [pending, startTransition] = useTransition();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  function onSubmit(values: ForgotPasswordValues) {
    startTransition(async () => {
      const result = await attempt(requestPasswordReset(values));
      if (result.error) setError("root", { message: result.error });
      else setSentTo(values.email);
    });
  }

  if (sentTo) {
    return (
      <AuthCard
        answer
        icon={MailCheck}
        title="Check your email"
        description={`If ${sentTo} has an account, we've sent it a link to choose a new password.`}
      >
        <p className="text-sm text-pretty text-muted-foreground">
          The link works once. Nothing there after a few minutes? Look in your spam folder, and
          check that this is the address you signed up with.
        </p>
        <Button variant="outline" className="mt-6 w-full" onClick={() => setSentTo(null)}>
          Try again
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Reset your password"
      description="We'll email you a link to choose a new one."
      notice={notice}
    >
      <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate aria-busy={pending}>
        <FieldGroup>
          <FormField label="Email" error={errors.email}>
            {(field) => (
              <Input {...field} type="email" autoComplete="email" {...register("email")} />
            )}
          </FormField>
          <FormError error={errors.root} />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Sending…" : "Email me a link"}
          </Button>
        </FieldGroup>
      </form>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/login" className="text-foreground underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}
