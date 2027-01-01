"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown } from "lucide-react";

import type { FieldControl } from "@/components/shared/form-field";
import { findCustomers, type CustomerMatch } from "@/features/customers/actions";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";

const TYPING_PAUSE_MS = 200;

type CustomerPickerProps = FieldControl & {
  value: CustomerMatch | null;
  onChange: (customer: CustomerMatch | null) => void;
  onBlur?: () => void;
  ref?: React.Ref<HTMLInputElement>;
};

/**
 * Finds a customer by any part of their name, email or phone number. The
 * search runs on the server, since a salon has more customers than anyone
 * would want to load to book one of them.
 */
export function CustomerPicker({ value, onChange, onBlur, ref, ...control }: CustomerPickerProps) {
  const [found, setFound] = useState<CustomerMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Which search is the latest, so a slow early answer can't replace it. */
  const latest = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  function search(text: string, pause = TYPING_PAUSE_MS) {
    clearTimeout(timer.current);
    const turn = (latest.current += 1);
    setSearching(true);
    setError(null);
    timer.current = setTimeout(async () => {
      const result = await attempt(findCustomers(text));
      if (turn !== latest.current) return;
      setSearching(false);
      setError(result.error ?? null);
      if (result.customers) setFound(result.customers);
    }, pause);
  }

  const items = useMemo(
    () => (value && !found.some(({ id }) => id === value.id) ? [value, ...found] : found),
    [found, value]
  );

  return (
    <Combobox.Root
      items={items}
      filter={null}
      value={value}
      onValueChange={(next: CustomerMatch | null) => onChange(next)}
      itemToStringLabel={(customer: CustomerMatch) => customer.name}
      isItemEqualToValue={(a: CustomerMatch, b: CustomerMatch) => a.id === b.id}
      onInputValueChange={(text, { reason }) => {
        if (reason === "input-change") search(text);
      }}
      onOpenChange={(open, { reason }) => {
        // Opened by typing, or by pasting a name, it is searching already.
        if (open && reason !== "input-change") search("", 0);
      }}
    >
      <Combobox.InputGroup
        className={cn(
          "flex h-8 w-full items-center rounded-lg border border-input transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
          control["aria-invalid"] &&
            "border-destructive ring-3 ring-destructive/20 dark:border-destructive/50 dark:ring-destructive/40"
        )}
      >
        <Combobox.Input
          {...control}
          ref={ref}
          onBlur={onBlur}
          aria-required
          placeholder="Name, email or phone"
          className="h-full w-full min-w-0 bg-transparent pl-2.5 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
        <Combobox.Trigger
          aria-label="Show customers"
          className="flex h-full w-8 shrink-0 items-center justify-center text-muted-foreground outline-none"
        >
          <ChevronDown className="size-4" aria-hidden />
        </Combobox.Trigger>
      </Combobox.InputGroup>

      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50 outline-none">
          <Combobox.Popup
            aria-busy={searching || undefined}
            className="max-h-[min(var(--available-height),18rem)] w-(--anchor-width) overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
          >
            <Combobox.Status className="px-2 py-1 text-xs text-muted-foreground empty:hidden">
              {error ?? (searching && found.length === 0 ? "Searching…" : null)}
            </Combobox.Status>
            <Combobox.Empty className="px-2 py-1.5 text-sm text-muted-foreground empty:hidden">
              {searching || error ? null : "Nobody matches that. Add them as a new customer instead."}
            </Combobox.Empty>
            <Combobox.List>
              {(customer: CustomerMatch) => (
                <Combobox.Item
                  key={customer.id}
                  value={customer}
                  className="flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-accent"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{customer.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[customer.phone, customer.email].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <Combobox.ItemIndicator>
                    <Check className="size-4" aria-hidden />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
