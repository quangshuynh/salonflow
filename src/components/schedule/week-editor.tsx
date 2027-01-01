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

/**
 * Times for each day of the week. A day can have several, or none. It is used
 * beside the sidebar and on phones, so it goes by the room it has.
 */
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
    <ul className="@container divide-y rounded-xl border">
      {WEEK.map((weekday) => {
        const name = weekdayName(weekday);
        const own = rows.filter((row) => row.weekday === weekday);
        return (
          <li key={weekday}>
            <div
              role="group"
              aria-labelledby={`${id}-${weekday}`}
              className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 px-4 py-3 @[38rem]:grid-cols-[5.5rem_1fr_auto]"
            >
              <span id={`${id}-${weekday}`} className="pt-1.5 text-sm font-medium">
                {name}
              </span>
              <div className="flex min-w-0 flex-col items-start gap-2 @max-[38rem]:col-span-2 @max-[38rem]:row-start-2">
                {own.length === 0 && (
                  <span className="text-sm text-muted-foreground @[38rem]:pt-1.5">
                    {emptyLabel}
                  </span>
                )}
                {own.map(({ index, start: from, end: to }, position) => {
                  const which = own.length > 1 ? ` ${position + 1}` : "";
                  const error = errors[index];
                  const field = {
                    type: "time",
                    required: true,
                    // On smaller phones a time only fits without its icon. Tapping
                    // it opens the phone's own picker either way.
                    className:
                      "min-w-0 flex-1 px-1.5 @max-[22rem]:[&::-webkit-calendar-picker-indicator]:hidden @[22rem]:px-2 @sm:w-31 @sm:flex-none @sm:px-2.5",
                    "aria-invalid": error ? true : undefined,
                    "aria-describedby": error ? `${id}-${index}-error` : undefined,
                  } as const;
                  return (
                    <div key={position} className="w-full">
                      <div className="flex items-center gap-1.5 @sm:gap-2">
                        <Input
                          {...field}
                          aria-label={`${name} from${which}`}
                          value={from}
                          onChange={(event) => change(index, { start: event.target.value })}
                        />
                        <span
                          className="text-sm text-muted-foreground @max-[19rem]:hidden"
                          aria-hidden
                        >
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
                {weekday === model && others && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="-ml-2.5"
                    onClick={() => onChange(copyDay(value, weekday))}
                  >
                    Copy to other days
                  </Button>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                className="-mr-2.5"
                onClick={() => add(weekday)}
              >
                <Plus data-icon="inline-start" />
                {own.length > 0 ? "Add another" : addLabel}
                <span className="sr-only"> on {name}</span>
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
