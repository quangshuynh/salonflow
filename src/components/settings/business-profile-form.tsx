"use client";

import { useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { SaveRow } from "@/components/settings/save-row";
import { FormField } from "@/components/shared/form-field";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { updateBusinessProfile } from "@/features/settings/actions";
import { attempt } from "@/lib/attempt";
import { businessProfileSchema, type BusinessProfileValues } from "@/lib/validations/settings";

export function BusinessProfileForm({ defaultValues }: { defaultValues: BusinessProfileValues }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<BusinessProfileValues>({
    resolver: zodResolver(businessProfileSchema),
    defaultValues,
  });

  function save(values: BusinessProfileValues) {
    startTransition(async () => {
      const result = await attempt(updateBusinessProfile(values));
      if (result.error) {
        setError("root", { message: result.error });
        return;
      }
      reset(values);
      toast.add({ title: "Saved your salon's details" });
    });
  }

  return (
    <form onSubmit={handleSubmit(save)} noValidate aria-busy={pending}>
      <FieldGroup>
        <FormField label="Name" error={errors.name}>
          {(field) => <Input {...field} {...register("name")} autoComplete="organization" required />}
        </FormField>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Email" error={errors.email}>
            {(field) => (
              <Input {...field} {...register("email")} type="email" autoComplete="email" required />
            )}
          </FormField>
          <FormField label="Phone" error={errors.phone}>
            {(field) => (
              <Input {...field} {...register("phone")} type="tel" autoComplete="tel" required />
            )}
          </FormField>
        </div>
        <FormField label="Address" error={errors.address}>
          {(field) => (
            <Input {...field} {...register("address")} autoComplete="street-address" required />
          )}
        </FormField>
        <FormField
          label="About"
          optional
          hint="A sentence or two for the top of your booking page."
          error={errors.about}
        >
          {(field) => <Textarea {...field} {...register("about")} rows={3} />}
        </FormField>
        <SaveRow error={errors.root} pending={pending} changed={isDirty} />
      </FieldGroup>
    </form>
  );
}
