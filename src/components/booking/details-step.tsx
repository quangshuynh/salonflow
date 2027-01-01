"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { StepActions } from "@/components/booking/step-actions";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { bookingContactSchema, type BookingContact } from "@/lib/validations/booking";

/** Who the appointment is for. Everything typed is kept, sent or not. */
export function DetailsStep({
  salonName,
  contact,
  summary,
  onType,
  onDone,
}: {
  salonName: string;
  contact: BookingContact;
  summary: React.ReactNode;
  /** With whatever is there so far, valid or not. */
  onType: (contact: BookingContact) => void;
  onDone: (contact: BookingContact) => void;
}) {
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<BookingContact>({
    resolver: zodResolver(bookingContactSchema),
    defaultValues: contact,
  });

  return (
    <form onSubmit={handleSubmit(onDone)} onBlur={() => onType(getValues())} noValidate>
      <FieldGroup className="[&_input]:h-11 [&_input]:text-base [&_label]:text-base [&_textarea]:text-base">
        <FormField label="Name" error={errors.name}>
          {(field) => <Input {...field} {...register("name")} autoComplete="name" required />}
        </FormField>
        <FormField label="Email" error={errors.email}>
          {(field) => (
            <Input
              {...field}
              {...register("email")}
              type="email"
              inputMode="email"
              autoComplete="email"
              required
            />
          )}
        </FormField>
        <FormField
          label="Phone"
          hint={`So ${salonName} can reach you if something changes.`}
          error={errors.phone}
        >
          {(field) => (
            <Input
              {...field}
              {...register("phone")}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
            />
          )}
        </FormField>
        <FormField label="Note for the salon" optional error={errors.note}>
          {(field) => <Textarea {...field} {...register("note")} rows={3} />}
        </FormField>
        <StepActions summary={summary}>
          <Button type="submit" size="touch">
            Review booking
          </Button>
        </StepActions>
      </FieldGroup>
    </form>
  );
}
