"use client";

import { useState, useTransition } from "react";

import { SaveRow } from "@/components/settings/save-row";
import { TimeZoneField } from "@/components/settings/time-zone-field";
import { FormField } from "@/components/shared/form-field";
import { useNow } from "@/components/shared/salon-clock";
import { FieldGroup } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { updateTimeZone } from "@/features/settings/actions";
import { useDraft } from "@/hooks/use-draft";
import { attempt } from "@/lib/attempt";
import { formatTime, zoneLabel } from "@/lib/format";
import { UNSET_TIME_ZONE } from "@/lib/time";

export function TimeZoneForm({ current, zones }: { current: string; zones: string[] }) {
  const toast = useToast();
  const now = useNow();
  const [pending, startTransition] = useTransition();
  const chosen = current === UNSET_TIME_ZONE ? "" : current;
  const [zone, setZone] = useDraft(chosen);
  const [error, setError] = useState<{ message: string } | null>(null);
  const changed = zone !== chosen;

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await attempt(updateTimeZone(zone));
      if (result.error) setError({ message: result.error });
      else toast.add({ title: "Saved your time zone" });
    });
  }

  return (
    <form method="post" onSubmit={save} aria-busy={pending}>
      <FieldGroup>
        <FormField
          label="City"
          hint={
            zone ? (
              <>
                It&apos;s {formatTime(now, zone)} there now ({zoneLabel(zone, now)}).
                {changed &&
                  " Appointments you already have stay at the same moment, so the times shown for them will change. Check your calendar afterwards."}
              </>
            ) : (
              "Pick the one nearest to your salon. Customers can't book online until you do."
            )
          }
        >
          {(field) => <TimeZoneField {...field} zones={zones} value={zone} onChange={setZone} />}
        </FormField>
        <SaveRow error={error} pending={pending} changed={changed} />
      </FieldGroup>
    </form>
  );
}
