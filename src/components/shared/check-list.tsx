"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

type CheckListProps = {
  legend: string;
  hint?: string;
  options: { value: string; label: string; note?: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  /** Shown when there is nothing to choose from. */
  emptyLabel: string;
};

/** Any number of a handful of things, with a quick way to take them all. */
export function CheckList({ legend, hint, options, value, onChange, emptyLabel }: CheckListProps) {
  const chosen = new Set(value);
  const all = options.length > 0 && options.every((option) => chosen.has(option.value));

  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className="float-left text-sm font-medium">{legend}</legend>
      <div className="flex items-center justify-between gap-2 pb-2">
        <p className="text-sm text-muted-foreground">{hint}</p>
        {options.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(all ? [] : options.map((option) => option.value))}
          >
            {all ? "Clear all" : "Select all"}
          </Button>
        )}
      </div>
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="grid max-h-56 gap-x-4 overflow-y-auto rounded-lg border py-1 sm:grid-cols-2">
          {options.map((option) => (
            <li key={option.value}>
              <label className="flex cursor-pointer items-start gap-2.5 px-3 py-1.5 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={chosen.has(option.value)}
                  onCheckedChange={(next) =>
                    onChange(
                      next
                        ? [...value, option.value]
                        : value.filter((item) => item !== option.value)
                    )
                  }
                />
                <span className="min-w-0">
                  {option.label}
                  {option.note && (
                    <span className="block text-muted-foreground">{option.note}</span>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
