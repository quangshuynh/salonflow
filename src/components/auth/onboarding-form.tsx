"use client";

import { useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { AuthCard } from "@/components/auth/auth-card";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { completeOnboarding, signOut } from "@/features/auth/actions";
import { useDeviceTimeZone } from "@/hooks/use-device-time-zone";
import { attempt } from "@/lib/attempt";
import { onboardingSchema, type OnboardingValues } from "@/lib/validations/auth";

export function OnboardingForm({
  email,
  defaultValues,
}: {
  /** Whose account this is. */
  email: string;
  defaultValues: Pick<OnboardingValues, "fullName" | "businessName">;
}) {
  const [pending, startTransition] = useTransition();
  const timeZone = useDeviceTimeZone() ?? undefined;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<OnboardingValues>({ resolver: zodResolver(onboardingSchema), defaultValues });

  function onSubmit(values: OnboardingValues) {
    startTransition(async () => {
      const result = await attempt(completeOnboarding({ ...values, timeZone }));
      if (result?.error) setError("root", { message: result.error });
    });
  }

  return (
    <AuthCard title="Set up your salon" description="Your account is ready. This is the last step.">
      <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate aria-busy={pending}>
        <FieldGroup>
          <FormField label="Your name" error={errors.fullName}>
            {(field) => (
              <Input
                {...field}
                autoComplete="name"
                defaultValue={defaultValues.fullName}
                {...register("fullName")}
              />
            )}
          </FormField>
          <FormField label="Salon name" error={errors.businessName}>
            {(field) => (
              <Input
                {...field}
                autoComplete="organization"
                defaultValue={defaultValues.businessName}
                {...register("businessName")}
              />
            )}
          </FormField>
          <FormError error={errors.root} />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Setting up…" : "Set up my salon"}
          </Button>
        </FieldGroup>
      </form>
      <p className="mt-4 text-center text-sm wrap-anywhere text-muted-foreground">
        Signed in as {email}.{" "}
        <button
          type="button"
          onClick={() => startTransition(() => signOut())}
          className="text-foreground underline underline-offset-4 outline-none focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Sign out
        </button>
      </p>
    </AuthCard>
  );
}
