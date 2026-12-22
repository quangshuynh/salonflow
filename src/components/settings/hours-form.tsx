"use client";

import { useState, useTransition } from "react";

import { WeekEditor } from "@/components/schedule/week-editor";
import { SaveRow } from "@/components/settings/save-row";
import { useToast } from "@/components/ui/toast";
import type { DayWindow } from "@/features/scheduling/types";
import { checkWeek, toRows } from "@/features/scheduling/week";
import { saveBusinessHours } from "@/features/settings/actions";
import { attempt } from "@/lib/attempt";

export function HoursForm({ hours }: { hours: DayWindow[] }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(() => toRows(hours));
  const [rows, setRows] = useState(saved);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<{ message: string } | null>(null);
  const { windows, errors } = checkWeek(rows);

  function save(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!windows) {
      setError({ message: "Some of these times need fixing first." });
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await attempt(saveBusinessHours(windows));
      if (result.error) {
        setError({ message: result.error });
        return;
      }
      setSaved(rows);
      setSubmitted(false);
      toast.add({ title: "Saved your opening hours" });
    });
  }

  return (
    <form method="post" onSubmit={save} noValidate aria-busy={pending} className="flex flex-col gap-4">
      <WeekEditor
        value={rows}
        onChange={setRows}
        errors={submitted ? errors : {}}
        emptyLabel="Closed"
        addLabel="Add hours"
        start={{ start: "09:00", end: "18:00" }}
      />
      <SaveRow
        error={error}
        pending={pending}
        changed={JSON.stringify(rows) !== JSON.stringify(saved)}
      />
    </form>
  );
}
