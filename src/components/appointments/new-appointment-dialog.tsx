"use client";

import { useMemo, useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";

import { CustomerPicker } from "@/components/appointments/customer-picker";
import { TimeFields, type TimeChoice } from "@/components/appointments/time-fields";
import { TimeWarningNotice } from "@/components/appointments/time-warning";
import { FormActions, FormDialog } from "@/components/shared/form-dialog";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createAppointment } from "@/features/appointments/actions";
import type { TimeWarning } from "@/features/appointments/conflicts";
import type { BookingOptions } from "@/features/appointments/options";
import type { CustomerMatch } from "@/features/customers/actions";
import type { StaffTimeProblem } from "@/features/scheduling/types";
import { groupServicesByCategory } from "@/features/services/helpers";
import { attempt } from "@/lib/attempt";
import { formatDuration, formatMoney } from "@/lib/format";
import { appointmentSchema, type AppointmentFormValues } from "@/lib/validations/appointment";

/** What is already known when the form opens. */
export type BookingPrefill = Partial<TimeChoice> & {
  customer?: CustomerMatch;
  serviceId?: string;
};

export type Booked = { appointmentId: string; customerName: string; date: string; time: string };

type NewAppointmentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: BookingOptions;
  prefill: BookingPrefill & { date: string };
  onBooked: (booked: Booked) => void;
};

export function NewAppointmentDialog({
  open,
  onOpenChange,
  options,
  prefill,
  onBooked,
}: NewAppointmentDialogProps) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="New appointment"
      className="sm:max-w-lg"
    >
      <NewAppointmentForm options={options} prefill={prefill} onBooked={onBooked} />
    </FormDialog>
  );
}

const NOBODY = { name: "", email: "", phone: "" };

function NewAppointmentForm({
  options,
  prefill,
  onBooked,
}: Pick<NewAppointmentDialogProps, "options" | "prefill" | "onBooked">) {
  const [pending, startTransition] = useTransition();
  const [customer, setCustomer] = useState<CustomerMatch | null>(prefill.customer ?? null);
  const [warning, setWarning] = useState<TimeWarning | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitted },
  } = useForm<AppointmentFormValues>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: {
      customerId: prefill.customer?.id ?? "",
      newCustomer: null,
      serviceId: prefill.serviceId ?? "",
      staffId: prefill.staffId ?? "",
      date: prefill.date,
      time: prefill.time ?? "",
      note: "",
    },
  });
  const [serviceId, staffId, date, time, newCustomer] = useWatch({
    control,
    name: ["serviceId", "staffId", "date", "time", "newCustomer"],
  });

  const serviceOptions = useMemo(
    () =>
      groupServicesByCategory(options.services.filter(({ isActive }) => isActive)).map(
        ({ label, services }) => ({
          label,
          options: services.map(({ id, name, durationMin, price }) => ({
            value: id,
            label: `${name}, ${formatDuration(durationMin)}, ${formatMoney(price)}`,
          })),
        })
      ),
    [options.services]
  );

  function pick(match: CustomerMatch | null) {
    setCustomer(match);
    setValue("newCustomer", null);
    setValue("customerId", match?.id ?? "", { shouldValidate: isSubmitted });
  }

  function choose(change: Partial<Pick<AppointmentFormValues, keyof TimeChoice | "serviceId">>) {
    // A different question needs a fresh answer.
    setWarning(null);
    clearErrors("root");
    for (const [field, value] of Object.entries(change)) {
      setValue(field as keyof TimeChoice, value, { shouldValidate: isSubmitted });
    }
  }

  function save(values: AppointmentFormValues, accepted: StaffTimeProblem[] = []) {
    startTransition(async () => {
      const result = await attempt(createAppointment({ ...values, accepted }));
      // They are on file by now, whatever else happened, so name them.
      if (result.customer) {
        const details = values.newCustomer ?? NOBODY;
        pick({ ...details, ...result.customer });
      }
      if (result.warning) {
        setWarning(result.warning);
        return;
      }
      setWarning(null);
      if (result.error) {
        setError("root", { message: result.error });
        return;
      }
      onBooked({
        appointmentId: result.appointmentId ?? "",
        customerName: values.newCustomer?.name ?? customer?.name ?? "",
        date: values.date,
        time: values.time,
      });
    });
  }

  return (
    <form
      onSubmit={handleSubmit((values) => save(values))}
      noValidate
      aria-busy={pending}
      className="flex flex-col gap-6"
    >
      <FieldGroup>
        {newCustomer ? (
          <fieldset className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <legend className="contents text-sm font-medium">New customer</legend>
              <Button
                type="button"
                variant="link"
                className="h-auto p-0"
                onClick={() => pick(customer)}
              >
                Choose an existing customer
              </Button>
            </div>
            <FormField label="Name" error={errors.newCustomer?.name}>
              {(field) => <Input {...field} {...register("newCustomer.name")} autoFocus required />}
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Email" error={errors.newCustomer?.email}>
                {(field) => (
                  <Input {...field} {...register("newCustomer.email")} type="email" required />
                )}
              </FormField>
              <FormField label="Phone" error={errors.newCustomer?.phone}>
                {(field) => (
                  <Input {...field} {...register("newCustomer.phone")} type="tel" required />
                )}
              </FormField>
            </div>
          </fieldset>
        ) : (
          <FormField
            label="Customer"
            error={errors.customerId}
            action={
              <Button
                type="button"
                variant="link"
                className="h-auto p-0"
                onClick={() => {
                  setValue("customerId", "");
                  setValue("newCustomer", NOBODY);
                  clearErrors("customerId");
                }}
              >
                New customer
              </Button>
            }
          >
            {(field) => (
              <Controller
                control={control}
                name="customerId"
                render={({ field: { ref, onBlur } }) => (
                  <CustomerPicker
                    {...field}
                    ref={ref}
                    onBlur={onBlur}
                    value={customer}
                    onChange={pick}
                  />
                )}
              />
            )}
          </FormField>
        )}

        <FormField label="Service" error={errors.serviceId}>
          {(field) => (
            <SelectField
              {...field}
              required
              placeholder="Select a service"
              options={serviceOptions}
              value={serviceId}
              onChange={(value) => choose({ serviceId: value })}
            />
          )}
        </FormField>

        <TimeFields
          value={{ staffId, date, time }}
          onChange={choose}
          errors={errors}
          serviceId={serviceId}
          options={options}
        />

        <FormField label="Note" optional hint="Only your team sees this." error={errors.note}>
          {(field) => <Textarea {...field} {...register("note")} rows={2} />}
        </FormField>

        <FormError error={errors.root} />
        {warning && (
          <TimeWarningNotice
            warning={warning}
            confirmLabel="Book anyway"
            pending={pending}
            onConfirm={handleSubmit((values) => save(values, warning.problems))}
          />
        )}
      </FieldGroup>
      <FormActions pending={pending} label="Book appointment" />
    </form>
  );
}
