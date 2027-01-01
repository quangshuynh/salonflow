"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";

import { TimeFields, type TimeChoice } from "@/components/appointments/time-fields";
import { TimeWarningNotice } from "@/components/appointments/time-warning";
import { FormError } from "@/components/shared/form-error";
import { useTimeZone } from "@/components/shared/salon-clock";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { moveAppointment } from "@/features/appointments/actions";
import type { TimeWarning } from "@/features/appointments/conflicts";
import { seenAs } from "@/features/appointments/helpers";
import type { BookingOptions } from "@/features/appointments/options";
import type { StaffTimeProblem } from "@/features/scheduling/types";
import { attempt } from "@/lib/attempt";
import { minutesToClock, toZoned } from "@/lib/time";
import { moveSchema, type MoveValues } from "@/lib/validations/appointment";
import type { AppointmentWithRelations } from "@/types";

/** Gives an appointment another time, another person, or both. */
export function MoveForm({
  appointment,
  options,
  onMoved,
  onChanged,
  onCancel,
}: {
  appointment: AppointmentWithRelations;
  options: BookingOptions;
  onMoved: (to: { date: string }) => void;
  /** It isn't what this form is about any more. */
  onChanged: (message: string) => void;
  onCancel: () => void;
}) {
  const timeZone = useTimeZone();
  const [pending, startTransition] = useTransition();
  const [warning, setWarning] = useState<TimeWarning | null>(null);
  const [current] = useState(() => toZoned(Date.parse(appointment.startsAt), timeZone));

  const {
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitted },
  } = useForm<MoveValues>({
    resolver: zodResolver(moveSchema),
    defaultValues: {
      appointmentId: appointment.id,
      staffId: appointment.staffId,
      date: current.date,
      time: minutesToClock(current.minutes),
      seen: seenAs(appointment),
    },
  });
  const [staffId, date, time] = useWatch({ control, name: ["staffId", "date", "time"] });

  function choose(change: Partial<TimeChoice>) {
    setWarning(null);
    clearErrors("root");
    for (const [field, value] of Object.entries(change)) {
      setValue(field as keyof TimeChoice, value, { shouldValidate: isSubmitted });
    }
  }

  function save(values: MoveValues, accepted: StaffTimeProblem[] = []) {
    startTransition(async () => {
      const result = await attempt(moveAppointment({ ...values, accepted }));
      if (result.warning) return setWarning(result.warning);
      setWarning(null);
      if (result.changed && result.error) return onChanged(result.error);
      if (result.error) return setError("root", { message: result.error });
      onMoved({ date: values.date });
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
        <TimeFields
          value={{ staffId, date, time }}
          onChange={choose}
          errors={errors}
          serviceId={appointment.serviceId}
          options={options}
          moving={appointment.id}
          keepStaffId={appointment.staffId}
        />
        <FormError error={errors.root} />
        {warning && (
          <TimeWarningNotice
            warning={warning}
            confirmLabel="Move anyway"
            pending={pending}
            onConfirm={handleSubmit((values) => save(values, warning.problems))}
          />
        )}
      </FieldGroup>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Keep as it is
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Moving…" : "Move appointment"}
        </Button>
      </div>
    </form>
  );
}
