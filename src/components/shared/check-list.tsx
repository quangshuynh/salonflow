"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

type CheckListProps = {
  legend: string;
  options: { value: string; label: string; note?: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  /** Shown when there is nothing to choose from. */
  emptyLabel: string;
};

/** Any number of a handful of things, with a quick way to take them all. */
export function CheckList({ legend, options, value, onChange, emptyLabel }: CheckListProps) {
  const id = useId();
  const chosen = new Set(value);
  const all = options.length > 0 && options.every((option) => chosen.has(option.value));
  // Somebody who has left, or a service off the menu, isn't offered here. That
  // is no reason to forget it when everything that is gets ticked at once.
  const notOffered = value.filter((item) => !options.some((option) => option.value === item));

  return (
    <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <span id={id} className="text-sm font-medium">
          {legend}
        </span>
        {options.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-mr-2.5"
            onClick={() =>
              onChange([...notOffered, ...(all ? [] : options.map((option) => option.value))])
            }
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
    </div>
  );
}
