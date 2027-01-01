"use client";

import { useState, useTransition } from "react";

import { WeekEditor } from "@/components/schedule/week-editor";
import { SaveRow } from "@/components/settings/save-row";
import { SwitchRow } from "@/components/shared/switch-row";
import { useToast } from "@/components/ui/toast";
import { WEEK, weekdayName } from "@/features/scheduling/weekdays";
import type { TeamSchedule } from "@/features/scheduling/types";
import { checkWeek, toRows } from "@/features/scheduling/week";
import { saveStaffSchedule } from "@/features/staff/actions";
import { attempt } from "@/lib/attempt";
import { formatClockRange } from "@/lib/format";
import type { StaffMember } from "@/types";

type Draft = { follows: boolean; hours: ReturnType<typeof toRows>; breaks: ReturnType<typeof toRows> };

/** When somebody works each week, and when they stop for a break. */
export function ScheduleForm({
  member,
  schedule,
}: {
  member: StaffMember;
  /** The hours they work now, whoever sets them. */
  schedule: Pick<TeamSchedule, "hours" | "breaks">;
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState<Draft>(() => ({
    follows: member.followsBusinessHours,
    hours: toRows(schedule.hours),
    breaks: toRows(schedule.breaks),
  }));
  const [draft, setDraft] = useState(saved);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<{ message: string } | null>(null);
  const hours = checkWeek(draft.hours);
  const breaks = checkWeek(draft.breaks);

  function save(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    // While they follow the salon's hours, their own aren't used or checked.
    const own = draft.follows ? [] : hours.windows;
    if (!own || !breaks.windows) {
      setError({ message: "Some of these times need fixing first." });
      return;
    }
    const values = { followsBusinessHours: draft.follows, hours: own, breaks: breaks.windows };
    setError(null);
    startTransition(async () => {
      const result = await attempt(saveStaffSchedule(member.id, values));
      if (result.error) {
        setError({ message: result.error });
        return;
      }
      // Hours that meet were saved as one. Whatever was typed since stays.
      const asSaved = {
        ...draft,
        hours: draft.follows ? draft.hours : toRows(values.hours),
        breaks: toRows(values.breaks),
      };
      setSaved(asSaved);
      setDraft((current) => (current === draft ? asSaved : current));
      setSubmitted(false);
      toast.add({ title: `Saved ${member.name}'s hours` });
    });
  }

  return (
    <form method="post" onSubmit={save} noValidate aria-busy={pending} className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <SwitchRow
          label="Works whenever the salon is open"
          hint="Changing your opening hours changes theirs too."
          checked={draft.follows}
          onChange={(follows) => setDraft({ ...draft, follows })}
        />
        {draft.follows ? (
          <SalonHours hours={schedule.hours} known={member.followsBusinessHours} />
        ) : (
          <WeekEditor
            value={draft.hours}
            onChange={(next) => setDraft({ ...draft, hours: next })}
            errors={submitted ? hours.errors : {}}
            emptyLabel="Not working"
            addLabel="Add hours"
            start={{ start: "09:00", end: "17:00" }}
          />
        )}
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Breaks</h3>
        <WeekEditor
          value={draft.breaks}
          onChange={(next) => setDraft({ ...draft, breaks: next })}
          errors={submitted ? breaks.errors : {}}
          emptyLabel="No break"
          addLabel="Add a break"
          start={{ start: "12:00", end: "12:30" }}
        />
      </div>
      <SaveRow
        error={error}
        pending={pending}
        changed={JSON.stringify(draft) !== JSON.stringify(saved)}
      />
    </form>
  );
}

function SalonHours({ hours, known }: { hours: TeamSchedule["hours"]; known: boolean }) {
  // Until it is saved, what we have is their own hours, not the salon's.
  if (!known) return null;
  return (
    <dl className="grid gap-y-1 text-sm sm:max-w-xs">
      {WEEK.map((weekday) => {
        const own = hours.filter((window) => window.weekday === weekday);
        return (
          <div key={weekday} className="flex justify-between gap-4">
            <dt>{weekdayName(weekday)}</dt>
            <dd className="text-right text-muted-foreground tabular-nums">
              {own.length === 0
                ? "Closed"
                : own.map(({ startsMin, endsMin }) => (
                    <span key={startsMin} className="block">
                      {formatClockRange(startsMin, endsMin)}
                    </span>
                  ))}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
