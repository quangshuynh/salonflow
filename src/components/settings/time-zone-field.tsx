"use client";

import { Button } from "@/components/ui/button";
import type { FieldControl } from "@/components/shared/form-field";
import { useDeviceTimeZone } from "@/hooks/use-device-time-zone";
import { UNSET_TIME_ZONE } from "@/lib/time";
import { cn } from "@/lib/utils";

/** "America/Indiana/Knox" reads as "Indiana, Knox" under America. */
const placeName = (zone: string) =>
  zone.split("/").slice(1).reverse().join(", ").replaceAll("_", " ") || zone;

/**
 * Every time zone by region. A native list, because it is long: phones show
 * their own picker for it, and typing a city's name finds it.
 */
export function TimeZoneField({
  zones,
  value,
  onChange,
  className,
  ...field
}: FieldControl & {
  zones: string[];
  value: string;
  onChange: (zone: string) => void;
  className?: string;
}) {
  const zoneHere = useDeviceTimeZone();
  // Some browsers say this to everybody, to give nothing away.
  const device = zoneHere === UNSET_TIME_ZONE ? null : zoneHere;
  const known = new Set(zones);
  if (value) known.add(value);
  if (device) known.add(device);
  const regions = new Map<string, string[]>();
  for (const zone of [...known].sort()) {
    const region = zone.includes("/") ? zone.split("/")[0] : "Other";
    regions.set(region, [...(regions.get(region) ?? []), zone]);
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <select
        {...field}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30"
      >
        <option value="" disabled>
          Choose a city
        </option>
        {[...regions].map(([region, own]) => (
          <optgroup key={region} label={region}>
            {own.map((zone) => (
              <option key={zone} value={zone}>
                {placeName(zone)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {device && device !== value && (
        <Button type="button" variant="outline" onClick={() => onChange(device)}>
          Use {placeName(device)}, like this device
        </Button>
      )}
    </div>
  );
}
