"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import { useForm } from "react-hook-form";

import { AuthCard } from "@/components/auth/auth-card";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button, ButtonLink } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signUp } from "@/features/auth/actions";
import { useDeviceTimeZone } from "@/hooks/use-device-time-zone";
import { attempt } from "@/lib/attempt";
import { signupSchema, type SignupValues } from "@/lib/validations/auth";

export function SignupForm() {
  const [pending, startTransition] = useTransition();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const timeZone = useDeviceTimeZone() ?? undefined;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: "", businessName: "", email: "", password: "" },
  });

  function onSubmit(values: SignupValues) {
    startTransition(async () => {
      const result = await attempt(signUp({ ...values, timeZone }));
      if (result?.error) setError("root", { message: result.error });
      else if (result?.confirmEmail) setSentTo(values.email);
    });
  }

  if (sentTo) {
    return (
      <AuthCard
        answer
        icon={MailCheck}
        title="Check your email"
        description={`We've written to ${sentTo}. Open the link in that email to finish setting up your salon.`}
      >
        <p className="text-sm text-pretty text-muted-foreground">
          Nothing there after a few minutes? Look in your spam folder. If you already have an
          account with this address, we haven&apos;t written: sign in instead.
        </p>
        <ButtonLink href="/login" variant="outline" className="mt-6 w-full">
          Go to sign in
        </ButtonLink>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create your account"
      description="Set up your salon and start managing your schedule."
    >
      {/* Sent before the page is ready, it must not put a password in the address. */}
      <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate aria-busy={pending}>
        <FieldGroup>
          <FormField label="Your name" error={errors.fullName}>
            {(field) => <Input {...field} autoComplete="name" {...register("fullName")} />}
          </FormField>
          <FormField label="Salon name" error={errors.businessName}>
            {(field) => (
              <Input {...field} autoComplete="organization" {...register("businessName")} />
            )}
          </FormField>
          <FormField label="Email" error={errors.email}>
            {(field) => (
              <Input {...field} type="email" autoComplete="email" {...register("email")} />
            )}
          </FormField>
          <FormField label="Password" hint="At least 8 characters." error={errors.password}>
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
            {pending ? "Creating account…" : "Create account"}
          </Button>
        </FieldGroup>
      </form>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="text-foreground underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}
