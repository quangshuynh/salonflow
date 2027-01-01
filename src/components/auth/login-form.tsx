"use client";

import { useTransition } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { AuthCard } from "@/components/auth/auth-card";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signIn } from "@/features/auth/actions";
import { attempt } from "@/lib/attempt";
import { loginSchema, type LoginValues } from "@/lib/validations/auth";

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const [pending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  function onSubmit(values: LoginValues) {
    startTransition(async () => {
      const result = await attempt(signIn(values, next));
      if (result?.error) setError("root", { message: result.error });
    });
  }

  return (
    <AuthCard title="Sign in" description="Welcome back to your salon." notice={notice}>
      {/* Sent before the page is ready, it must not put a password in the address. */}
      <form method="post" onSubmit={handleSubmit(onSubmit)} noValidate aria-busy={pending}>
        <FieldGroup>
          <FormField label="Email" error={errors.email}>
            {(field) => (
              <Input {...field} type="email" autoComplete="email" {...register("email")} />
            )}
          </FormField>
          <FormField
            label="Password"
            error={errors.password}
            action={
              <Link
                href="/forgot-password"
                className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Forgot it?
              </Link>
            }
          >
            {(field) => (
              <Input
                {...field}
                type="password"
                autoComplete="current-password"
                {...register("password")}
              />
            )}
          </FormField>
          <FormError error={errors.root} />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </FieldGroup>
      </form>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        New to SalonFlow?{" "}
        <Link href="/signup" className="text-foreground underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </AuthCard>
  );
}
