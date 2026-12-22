"use client";

import { useSyncExternalStore, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";

import { BookingLink } from "@/components/settings/booking-link";
import { SaveRow } from "@/components/settings/save-row";
import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { SwitchRow } from "@/components/shared/switch-row";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { bookingPath } from "@/features/booking/paths";
import { BRAND_COLORS, type BrandColor } from "@/features/booking/types";
import { updateBookingSettings } from "@/features/settings/actions";
import { attempt } from "@/lib/attempt";
import { countOf, formatWait } from "@/lib/format";
import {
  BOOKING_CHOICES,
  bookingSettingsSchema,
  type BookingSettingsValues,
} from "@/lib/validations/settings";

const BRAND_NAMES: Record<BrandColor, string> = {
  emerald: "Emerald",
  rose: "Rose",
  violet: "Violet",
  sky: "Sky",
  amber: "Amber",
  slate: "Slate",
};

const RULES = [
  {
    name: "intervalMin",
    label: "Offer a time every",
    say: (value: number) => countOf(value, "minute"),
  },
  {
    name: "minNoticeMin",
    label: "Shortest notice",
    say: (value: number) => (value === 0 ? "None" : formatWait(value)),
  },
  {
    name: "maxAdvanceDays",
    label: "Furthest ahead",
    say: (value: number) => countOf(value, "day"),
  },
  {
    name: "changeNoticeMin",
    label: "Customers can change or cancel until",
    say: (value: number) => (value === 0 ? "The visit starts" : `${formatWait(value)} before`),
  },
] as const;

const never = () => () => {};

export function OnlineBookingForm({ defaultValues }: { defaultValues: BookingSettingsValues }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const host = useSyncExternalStore(
    never,
    () => window.location.host,
    () => ""
  );
  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<BookingSettingsValues>({
    resolver: zodResolver(bookingSettingsSchema),
    defaultValues,
  });
  const autoConfirm = useWatch({ control, name: "autoConfirm" });

  function save(values: BookingSettingsValues) {
    startTransition(async () => {
      const result = await attempt(updateBookingSettings(values));
      if (result.error) {
        setError("root", { message: result.error });
        return;
      }
      reset(values);
      toast.add({
        title: values.enabled ? "Online booking is on" : "Online booking is off",
      });
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {defaultValues.enabled && defaultValues.slug && (
        <BookingLink path={bookingPath(defaultValues.slug)} />
      )}
      <form method="post" onSubmit={handleSubmit(save)} noValidate aria-busy={pending}>
        <FieldGroup>
          <Controller
            control={control}
            name="enabled"
            render={({ field }) => (
              <SwitchRow
                label="Take bookings online"
                hint="When this is off, your page shows your services and hours, and asks people to call."
                checked={field.value}
                onChange={field.onChange}
              />
            )}
          />

          <FormField label="Page address" error={errors.slug}>
            {(field) => (
              <div className="flex items-center gap-1">
                <span className="shrink-0 text-sm text-muted-foreground max-sm:max-w-32 max-sm:truncate">
                  {host}/book/
                </span>
                <Input
                  {...field}
                  {...register("slug")}
                  placeholder="your-salon"
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            )}
          </FormField>

          <Controller
            control={control}
            name="brandColor"
            render={({ field }) => (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium">Accent color</legend>
                <div className="flex flex-wrap gap-2">
                  {BRAND_COLORS.map((color) => (
                    <label
                      key={color}
                      data-brand={color}
                      className="flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-sm has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                    >
                      <input
                        type="radio"
                        className="sr-only"
                        name={field.name}
                        value={color}
                        checked={field.value === color}
                        onChange={() => field.onChange(color)}
                      />
                      <span className="size-3.5 rounded-full bg-primary" aria-hidden />
                      {BRAND_NAMES[color]}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          />

          <div className="grid items-end gap-5 sm:grid-cols-2">
            {RULES.map(({ name, label, say }) => (
              <Controller
                key={name}
                control={control}
                name={name}
                render={({ field, fieldState }) => (
                  <FormField label={label} error={fieldState.error}>
                    {(ids) => (
                      <SelectField
                        {...ids}
                        ref={field.ref}
                        // Whatever is already set stays a choice, listed or not.
                        options={[...new Set([...BOOKING_CHOICES[name], defaultValues[name]])]
                          .sort((a, b) => a - b)
                          .map((value) => ({ value: String(value), label: say(value) }))}
                        value={String(field.value)}
                        onChange={(value) => field.onChange(Number(value))}
                      />
                    )}
                  </FormField>
                )}
              />
            ))}
          </div>

          <Controller
            control={control}
            name="autoConfirm"
            render={({ field }) => (
              <SwitchRow
                label="Confirm bookings straight away"
                hint={
                  autoConfirm
                    ? "Customers are told their appointment is confirmed as soon as they book."
                    : "Bookings arrive as requests. The time is held while you decide."
                }
                checked={field.value}
                onChange={field.onChange}
              />
            )}
          />

          <SaveRow error={errors.root} pending={pending} changed={isDirty} />
        </FieldGroup>
      </form>
    </div>
  );
}
