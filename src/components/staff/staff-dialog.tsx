"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { UserPlus } from "lucide-react";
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
import { createStaff, updateStaff } from "@/features/staff/actions";
import { STAFF_ROLE_LABELS } from "@/features/staff/constants";
import { attempt } from "@/lib/attempt";
import { formatDuration } from "@/lib/format";
import { staffSchema, type StaffFormValues } from "@/lib/validations/staff";
import type { Service, StaffMember } from "@/types";

const ROLES = Object.entries(STAFF_ROLE_LABELS).map(([value, label]) => ({ value, label }));

export function NewStaffButton({
  services,
  className,
}: {
  services: Service[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={className} onClick={() => setOpen(true)}>
        <UserPlus data-icon="inline-start" />
        New team member
      </Button>
      <StaffDialog services={services} open={open} onOpenChange={setOpen} />
    </>
  );
}

type StaffDialogProps = {
  /** Edits this person; without one, adds somebody new. */
  member?: StaffMember;
  /** The services they perform now. */
  performs?: string[];
  /** The menu to choose from. */
  services: Service[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function StaffDialog({
  member,
  performs,
  services,
  open,
  onOpenChange,
}: StaffDialogProps) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={member ? `Edit ${member.name}` : "New team member"}
      description={
        member ? undefined : "They work your opening hours until you give them hours of their own."
      }
      className="sm:max-w-lg"
    >
      <StaffForm
        member={member}
        performs={performs}
        services={services}
        onSaved={() => onOpenChange(false)}
      />
    </FormDialog>
  );
}

function StaffForm({
  member,
  performs,
  services,
  onSaved,
}: Pick<StaffDialogProps, "member" | "performs" | "services"> & { onSaved: () => void }) {
  const [pending, startTransition] = useTransition();
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<StaffFormValues>({
    resolver: zodResolver(staffSchema),
    defaultValues: {
      name: member?.name ?? "",
      role: member?.role,
      onlineBooking: member?.onlineBooking ?? true,
      // Somebody new usually does most of the menu, so start from all of it.
      serviceIds: performs ?? services.map(({ id }) => id),
    },
  });

  function save(values: StaffFormValues) {
    startTransition(async () => {
      const result = await attempt(member ? updateStaff(member.id, values) : createStaff(values));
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
            name="role"
            render={({ field, fieldState }) => (
              <FormField label="Role" error={fieldState.error}>
                {({ "aria-invalid": invalid, ...ids }) => (
                  <SelectField
                    {...ids}
                    ref={field.ref}
                    options={ROLES}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    invalid={invalid}
                    placeholder="Choose a role"
                    required
                  />
                )}
              </FormField>
            )}
          />
        </div>
        <Controller
          control={control}
          name="serviceIds"
          render={({ field }) => (
            <CheckList
              legend="Services they perform"
              options={services.map(({ id, name, durationMin }) => ({
                value: id,
                label: name,
                note: formatDuration(durationMin),
              }))}
              value={field.value}
              onChange={field.onChange}
              emptyLabel="Your menu is empty. Add services, then come back to choose theirs."
            />
          )}
        />
        <Controller
          control={control}
          name="onlineBooking"
          render={({ field }) => (
            <SwitchRow
              label="Customers can book them online"
              hint="You can always book them yourself."
              checked={field.value}
              onChange={field.onChange}
            />
          )}
        />
        <FormError error={errors.root} />
      </FieldGroup>
      <FormActions pending={pending} label={member ? "Save changes" : "Add to team"} />
    </form>
  );
}
