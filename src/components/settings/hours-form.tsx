"use client";

import { useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";

import { WeekEditor } from "@/components/schedule/week-editor";
import { SaveRow } from "@/components/settings/save-row";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { DayWindow } from "@/features/scheduling/types";
import { checkWeek, toRows } from "@/features/scheduling/week";
import { saveBusinessHours } from "@/features/settings/actions";
import { attempt } from "@/lib/attempt";

/** Close to what most salons do, and quicker to correct than to fill in. */
const USUAL_DAY = { start: "09:00", end: "18:00" };
const USUAL_WEEK = [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, ...USUAL_DAY }));

export function HoursForm({ hours }: { hours: DayWindow[] }) {
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(() => toRows(hours));
  const [rows, setRows] = useState(saved);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<{ message: string } | null>(null);
  const { windows, errors } = checkWeek(rows);

  function startWithUsual() {
    // The button leaves with the empty week, so the focus moves on to it.
    flushSync(() => setRows(USUAL_WEEK));
    form.current?.querySelector("input")?.focus();
  }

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
      // Hours that meet were saved as one. Whatever was typed since stays.
      const asSaved = toRows(windows);
      setSaved(asSaved);
      setRows((current) => (current === rows ? asSaved : current));
      setSubmitted(false);
      toast.add({ title: "Saved your opening hours" });
    });
  }

  return (
    <form
      ref={form}
      method="post"
      onSubmit={save}
      noValidate
      aria-busy={pending}
      className="flex flex-col gap-4"
    >
      {rows.length === 0 && (
        <Button type="button" variant="outline" className="self-start" onClick={startWithUsual}>
          Start with Monday to Saturday, 9 to 6
        </Button>
      )}
      <WeekEditor
        value={rows}
        onChange={setRows}
        errors={submitted ? errors : {}}
        emptyLabel="Closed"
        addLabel="Add hours"
        start={USUAL_DAY}
      />
      <SaveRow
        error={error}
        pending={pending}
        changed={JSON.stringify(rows) !== JSON.stringify(saved)}
      />
    </form>
  );
}
