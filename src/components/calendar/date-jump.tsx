"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";

import { useFilters } from "@/components/shared/filters";
import { Input } from "@/components/ui/input";
import { dateParam, hrefWith } from "@/lib/search-params";
import type { LocalDate } from "@/lib/time";

/** Goes straight to a date, once there is a whole one to go to. */
export function DateJump({ date }: { date: LocalDate }) {
  const { params, go } = useFilters();
  const pathname = usePathname();
  const [value, setValue] = useState<string>(date);
  const [shown, setShown] = useState(date);
  if (shown !== date) {
    setShown(date);
    setValue(date);
  }

  return (
    <Input
      type="date"
      aria-label="Go to date"
      value={value}
      className="w-auto"
      onChange={(event) => {
        setValue(event.target.value);
        const next = dateParam(event.target.value);
        if (next && next !== date) go(hrefWith(pathname, params, { date: next }));
      }}
    />
  );
}
