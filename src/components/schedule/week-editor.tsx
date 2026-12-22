"use client";

import { useId } from "react";
import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { weekdayName, WEEK } from "@/features/scheduling/weekdays";
import { copyDay, type WeekRow } from "@/features/scheduling/week";

type WeekEditorProps = {
  value: WeekRow[];
  onChange: (rows: WeekRow[]) => void;
  /** What is wrong, by position in `value`. */
  errors: Record<number, string>;
  /** What a day without any rows means: "Closed", "Not working", "No break". */
  emptyLabel: string;
  addLabel: string;
  /** What a new row starts as. */
  start: { start: string; end: string };
};

/** Times for each day of the week. A day can have several, or none. */
export function WeekEditor({
  value,
  onChange,
  errors,
  emptyLabel,
  addLabel,
  start,
}: WeekEditorProps) {
  const id = useId();
  const rows = value.map((row, index) => ({ ...row, index }));
  const change = (index: number, changes: Partial<WeekRow>) =>
    onChange(value.map((row, at) => (at === index ? { ...row, ...changes } : row)));
  // Copying is offered beside the first day that has something to copy.
  const model = WEEK.find((day) => value.some(({ weekday }) => weekday === day));
  const others = new Set(value.map(({ weekday }) => weekday)).size > 1;

  function add(weekday: number) {
    const own = value.filter((row) => row.weekday === weekday);
    // Carry on from where the day leaves off, rather than overlapping it.
    const last = own.at(-1)?.end;
    onChange([...value, { weekday, start: last ?? start.start, end: last ? "" : start.end }]);
  }

  return (
    <ul className="divide-y rounded-xl border">
      {WEEK.map((weekday) => {
        const name = weekdayName(weekday);
        const own = rows.filter((row) => row.weekday === weekday);
        return (
          <li key={weekday}>
            <div
              role="group"
              aria-labelledby={`${id}-${weekday}`}
              className="grid gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[6.5rem_auto_1fr]"
            >
              <span id={`${id}-${weekday}`} className="text-sm font-medium sm:pt-1.5">
                {name}
              </span>
              <div className="flex min-w-0 flex-col gap-2">
                {own.length === 0 && (
                  <span className="text-sm text-muted-foreground sm:pt-1.5">{emptyLabel}</span>
                )}
                {own.map(({ index, start: from, end: to }, position) => {
                  const which = own.length > 1 ? ` ${position + 1}` : "";
                  const error = errors[index];
                  const field = {
                    type: "time",
                    required: true,
                    className: "w-31 shrink-0",
                    "aria-invalid": error ? true : undefined,
                    "aria-describedby": error ? `${id}-${index}-error` : undefined,
                  } as const;
                  return (
                    <div key={position}>
                      <div className="flex items-center gap-2">
                        <Input
                          {...field}
                          aria-label={`${name} from${which}`}
                          value={from}
                          onChange={(event) => change(index, { start: event.target.value })}
                        />
                        <span className="text-sm text-muted-foreground" aria-hidden>
                          to
                        </span>
                        <Input
                          {...field}
                          aria-label={`${name} to${which}`}
                          value={to}
                          onChange={(event) => change(index, { end: event.target.value })}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => onChange(value.filter((_, at) => at !== index))}
                        >
                          <X />
                          <span className="sr-only">
                            Remove {name}
                            {which}
                          </span>
                        </Button>
                      </div>
                      {error && (
                        <p id={`${id}-${index}-error`} className="pt-1 text-sm text-destructive">
                          {error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-start gap-1 max-sm:-ml-2.5 sm:justify-end">
                {weekday === model && others && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onChange(copyDay(value, weekday))}
                  >
                    Copy to other days
                  </Button>
                )}
                <Button type="button" variant="ghost" onClick={() => add(weekday)}>
                  <Plus data-icon="inline-start" />
                  {own.length > 0 ? "Add another" : addLabel}
                  <span className="sr-only"> on {name}</span>
                </Button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
