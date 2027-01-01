"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarX } from "lucide-react";
import { useForm } from "react-hook-form";

import { DatedList } from "@/components/schedule/dated-list";
import { FormActions, FormDialog } from "@/components/shared/form-dialog";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { SalonSchedule } from "@/features/scheduling/types";
import { addClosure, removeClosure } from "@/features/settings/actions";
import { attempt } from "@/lib/attempt";
import { formatDays } from "@/lib/format";
import { closureSchema, type ClosureValues } from "@/lib/validations/schedule";

export function ClosedDays({
  closures,
  today,
}: {
  closures: SalonSchedule["closures"];
  today: string;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="w-full">
        <DatedList
          entries={closures.map(({ id, startsOn, endsOn, reason }) => ({
            id,
            when: formatDays(startsOn, endsOn),
            reason,
          }))}
          emptyLabel="No closed days coming up."
          removedLabel="Open again"
          onRemove={removeClosure}
        />
      </div>
      <Button variant="outline" onClick={() => setAdding(true)}>
        <CalendarX data-icon="inline-start" />
        Add closed days
      </Button>
      <FormDialog
        open={adding}
        onOpenChange={setAdding}
        title="Add closed days"
        description="Nobody can book online on these days. Appointments you already have stay."
      >
        <ClosureForm today={today} onSaved={() => setAdding(false)} />
      </FormDialog>
    </div>
  );
}

function ClosureForm({ today, onSaved }: { today: string; onSaved: () => void }) {
  const [pending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<ClosureValues>({
    resolver: zodResolver(closureSchema(today)),
    defaultValues: { startsOn: today, endsOn: today, reason: "" },
  });

  function save(values: ClosureValues) {
    startTransition(async () => {
      const result = await attempt(addClosure(values));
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
        <div className="grid items-start gap-4 min-[22rem]:grid-cols-2">
          <FormField label="First day" error={errors.startsOn}>
            {(field) => (
              <Input
                {...field}
                {...register("startsOn", {
                  // One day is the usual case, so the last day keeps up.
                  onChange: ({ target }) =>
                    getValues("endsOn") < target.value && setValue("endsOn", target.value),
                })}
                type="date"
                required
              />
            )}
          </FormField>
          <FormField label="Last day" error={errors.endsOn}>
            {(field) => <Input {...field} {...register("endsOn")} type="date" required />}
          </FormField>
        </div>
        <FormField
          label="Reason"
          optional
          hint="Customers see this on your booking page."
          error={errors.reason}
        >
          {(field) => <Input {...field} {...register("reason")} placeholder="Public holiday" />}
        </FormField>
        <FormError error={errors.root} />
      </FieldGroup>
      <FormActions pending={pending} label="Add closed days" />
    </form>
  );
}
