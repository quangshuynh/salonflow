"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { Controller, useForm } from "react-hook-form";

import { CheckList } from "@/components/shared/check-list";
import { FormActions, FormDialog } from "@/components/shared/form-dialog";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { SwitchRow } from "@/components/shared/switch-row";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createService, updateService } from "@/features/services/actions";
import { SERVICE_CATEGORY_LABELS } from "@/features/services/constants";
import { STAFF_ROLE_LABELS } from "@/features/staff/constants";
import { attempt } from "@/lib/attempt";
import { serviceSchema, type ServiceFormValues } from "@/lib/validations/service";
import type { Service, StaffMember } from "@/types";

const CATEGORIES = Object.entries(SERVICE_CATEGORY_LABELS).map(([value, label]) => ({
  value,
  label,
}));

export function NewServiceButton({
  team,
  className,
}: {
  team: StaffMember[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={className} onClick={() => setOpen(true)}>
        <Plus data-icon="inline-start" />
        New service
      </Button>
      <ServiceDialog team={team} open={open} onOpenChange={setOpen} />
    </>
  );
}

type ServiceDialogProps = {
  /** Edits this service; without one, adds another. */
  service?: Service;
  /** Who performs it now. */
  performedBy?: string[];
  team: StaffMember[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ServiceDialog({
  service,
  performedBy,
  team,
  open,
  onOpenChange,
}: ServiceDialogProps) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={service ? `Edit ${service.name}` : "New service"}
      description={
        service
          ? "Appointments already booked keep the price and length they were booked with."
          : undefined
      }
      className="sm:max-w-lg"
    >
      <ServiceForm
        service={service}
        performedBy={performedBy}
        team={team}
        onSaved={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

function ServiceForm({
  service,
  performedBy,
  team,
  onSaved,
}: Pick<ServiceDialogProps, "service" | "performedBy" | "team"> & { onSaved: () => void }) {
  const [pending, startTransition] = useTransition();
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ServiceFormValues>({
    resolver: zodResolver(serviceSchema),
    defaultValues: {
      name: service?.name ?? "",
      category: service?.category,
      durationMin: service?.durationMin,
      price: service?.price,
      description: service?.description ?? "",
      bufferBeforeMin: service?.bufferBeforeMin ?? 0,
      bufferAfterMin: service?.bufferAfterMin ?? 0,
      onlineBooking: service?.onlineBooking ?? true,
      staffIds: performedBy ?? team.map(({ id }) => id),
    },
  });
  const number = { valueAsNumber: true } as const;

  function save(values: ServiceFormValues) {
    startTransition(async () => {
      const result = await attempt(
        service ? updateService(service.id, values) : createService(values)
      );
      if (result.error) setError("root", { message: result.error });
      else onSaved();
    });
  }

  return (
    <form
      onSubmit={handleSubmit(save)}
      noValidate
      aria-busy={pending}
      className="flex flex-col gap-6"
    >
      <FieldGroup>
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <FormField label="Name" error={errors.name}>
            {(field) => <Input {...field} {...register("name")} autoComplete="off" required />}
          </FormField>
          <Controller
            control={control}
            name="category"
            render={({ field, fieldState }) => (
              <FormField label="Category" error={fieldState.error}>
                {({ "aria-invalid": invalid, ...ids }) => (
                  <SelectField
                    {...ids}
                    ref={field.ref}
                    options={CATEGORIES}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    invalid={invalid}
                    placeholder="Choose a category"
                    required
                  />
                )}
              </FormField>
            )}
          />
          <FormField label="Length in minutes" error={errors.durationMin}>
            {(field) => (
              <Input
                {...field}
                {...register("durationMin", number)}
                type="number"
                inputMode="numeric"
                min={5}
                step={5}
                required
              />
            )}
          </FormField>
          <FormField label="Price in dollars" error={errors.price}>
            {(field) => (
              <Input
                {...field}
                {...register("price", number)}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                required
              />
            )}
          </FormField>
        </div>
        <FormField
          label="Description"
          optional
          hint="Customers read this when they choose a service."
          error={errors.description}
        >
          {(field) => <Textarea {...field} {...register("description")} rows={2} />}
        </FormField>
        <fieldset className="grid grid-cols-2 items-start gap-5">
          <legend className="float-left text-sm font-medium">Time around it</legend>
          <p className="col-span-2 -mt-3 text-sm text-muted-foreground">
            Minutes kept free for setting up and cleaning. Customers don&apos;t see them.
          </p>
          <FormField label="Before" error={errors.bufferBeforeMin}>
            {(field) => (
              <Input
                {...field}
                {...register("bufferBeforeMin", number)}
                type="number"
                inputMode="numeric"
                min={0}
                step={5}
              />
            )}
          </FormField>
          <FormField label="After" error={errors.bufferAfterMin}>
            {(field) => (
              <Input
                {...field}
                {...register("bufferAfterMin", number)}
                type="number"
                inputMode="numeric"
                min={0}
                step={5}
              />
            )}
          </FormField>
        </fieldset>
        <Controller
          control={control}
          name="staffIds"
          render={({ field }) => (
            <CheckList
              legend="Who performs it"
              options={team.map(({ id, name, role }) => ({
                value: id,
                label: name,
                note: STAFF_ROLE_LABELS[role],
              }))}
              value={field.value}
              onChange={field.onChange}
              emptyLabel="Nobody is on your team yet. Add them, then come back to choose."
            />
          )}
        />
        <Controller
          control={control}
          name="onlineBooking"
          render={({ field }) => (
            <SwitchRow
              label="Customers can book it online"
              hint="You can always book it yourself."
              checked={field.value}
              onChange={field.onChange}
            />
          )}
        />
        <FormError error={errors.root} />
      </FieldGroup>
      <FormActions pending={pending} label={service ? "Save changes" : "Add to menu"} />
    </form>
  );
}
