"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { UserPlus } from "lucide-react";
import { useForm } from "react-hook-form";

import { FormActions, FormDialog } from "@/components/shared/form-dialog";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createCustomer, updateCustomer } from "@/features/customers/actions";
import { attempt } from "@/lib/attempt";
import { customerSchema, type CustomerFormValues } from "@/lib/validations/customer";
import type { Customer } from "@/types";

export function NewCustomerButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={className} onClick={() => setOpen(true)}>
        <UserPlus data-icon="inline-start" />
        New customer
      </Button>
      <CustomerDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

type CustomerDialogProps = {
  /** Edits this customer; without one, adds a new one. */
  customer?: Customer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CustomerDialog({ customer, open, onOpenChange }: CustomerDialogProps) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={customer ? "Edit customer" : "New customer"}
    >
      <CustomerForm customer={customer} onSaved={() => onOpenChange(false)} />
    </FormDialog>
  );
}

function CustomerForm({ customer, onSaved }: { customer?: Customer; onSaved: () => void }) {
  const [pending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: customer?.name ?? "",
      email: customer?.email ?? "",
      phone: customer?.phone ?? "",
    },
  });

  function save(values: CustomerFormValues) {
    startTransition(async () => {
      const result = await attempt(
        customer ? updateCustomer(customer.id, values) : createCustomer(values)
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
        <FormField label="Name" error={errors.name}>
          {(field) => <Input {...field} {...register("name")} autoComplete="off" required />}
        </FormField>
        <FormField label="Email" error={errors.email}>
          {(field) => (
            <Input {...field} {...register("email")} type="email" autoComplete="off" required />
          )}
        </FormField>
        <FormField label="Phone" error={errors.phone}>
          {(field) => (
            <Input {...field} {...register("phone")} type="tel" autoComplete="off" required />
          )}
        </FormField>
        <FormError error={errors.root} />
      </FieldGroup>
      <FormActions pending={pending} label={customer ? "Save changes" : "Add customer"} />
    </form>
  );
}
