"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarX } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { DatedList } from "@/components/schedule/dated-list";
import { FormActions, FormDialog } from "@/components/shared/form-dialog";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { useTimeZone } from "@/components/shared/salon-clock";
import { SwitchRow } from "@/components/shared/switch-row";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { TimeOff } from "@/features/scheduling/types";
import { describeTimeOff } from "@/features/staff/time-off";
import { addTimeOff, removeTimeOff } from "@/features/staff/actions";
import { attempt } from "@/lib/attempt";
import { timeOffSchema, type TimeOffValues } from "@/lib/validations/schedule";
import type { StaffMember } from "@/types";

export function TimeOffList({
  member,
  timeOff,
  today,
}: {
  member: StaffMember;
  timeOff: TimeOff[];
  today: string;
}) {
  const timeZone = useTimeZone();
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="w-full">
        <DatedList
          entries={timeOff.map((leave) => ({
            id: leave.id,
            when: describeTimeOff(leave, timeZone),
            reason: leave.reason,
          }))}
          emptyLabel="No time off coming up."
          removedLabel="Removed time off"
          onRemove={removeTimeOff}
        />
      </div>
      <Button variant="outline" onClick={() => setAdding(true)}>
        <CalendarX data-icon="inline-start" />
        Add time off
      </Button>
      <FormDialog
        open={adding}
        onOpenChange={setAdding}
        title={`Time off for ${member.name}`}
        description="Nobody can book them online then. Appointments they already have stay."
      >
        <TimeOffForm member={member} today={today} onSaved={() => setAdding(false)} />
      </FormDialog>
    </div>
  );
}

function TimeOffForm({
  member,
  today,
  onSaved,
}: {
  member: StaffMember;
  today: string;
  onSaved: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<TimeOffValues>({
    resolver: zodResolver(timeOffSchema(today)),
    defaultValues: {
      allDay: true,
      startsOn: today,
      endsOn: today,
      startsAt: "09:00",
      endsAt: "17:00",
      reason: "",
    },
  });
  const allDay = useWatch({ control, name: "allDay" });

  function save(values: TimeOffValues) {
    startTransition(async () => {
      const result = await attempt(addTimeOff(member.id, values));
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
        <Controller
          control={control}
          name="allDay"
          render={({ field }) => (
            <SwitchRow label="Whole days" checked={field.value} onChange={field.onChange} />
          )}
        />
        <div className="grid items-start gap-4 min-[22rem]:grid-cols-2">
          <FormField label={allDay ? "First day" : "From"} error={errors.startsOn}>
            {(field) => (
              <Input
                {...field}
                {...register("startsOn", {
                  onChange: ({ target }) =>
                    getValues("endsOn") < target.value && setValue("endsOn", target.value),
                })}
                type="date"
                required
              />
            )}
          </FormField>
          {!allDay && (
            <FormField label="Start time" error={errors.startsAt}>
              {(field) => <Input {...field} {...register("startsAt")} type="time" required />}
            </FormField>
          )}
          <FormField label={allDay ? "Last day" : "Until"} error={errors.endsOn}>
            {(field) => <Input {...field} {...register("endsOn")} type="date" required />}
          </FormField>
          {!allDay && (
            <FormField label="End time" error={errors.endsAt}>
              {(field) => <Input {...field} {...register("endsAt")} type="time" required />}
            </FormField>
          )}
        </div>
        <FormField
          label="Reason"
          optional
          hint="Only your team sees this."
          error={errors.reason}
        >
          {(field) => <Input {...field} {...register("reason")} />}
        </FormField>
        <FormError error={errors.root} />
      </FieldGroup>
      <FormActions pending={pending} label="Add time off" />
    </form>
  );
}
