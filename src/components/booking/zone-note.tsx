"use client";

import { useDeviceTimeZone } from "@/hooks/use-device-time-zone";
import { formatTime, zoneLabel } from "@/lib/format";

/** Says whose clock a time is on, when it isn't the one on this device. */
export function ZoneNote({
  timeZone,
  at,
  className,
}: {
  timeZone: string;
  /** An instant to compare the clocks at; they can differ by season. */
  at: string | number;
  className?: string;
}) {
  const device = useDeviceTimeZone();
  if (!device || formatTime(at, device) === formatTime(at, timeZone)) return null;
  const instant = new Date(at).getTime();
  return (
    <p className={className}>
      Times are on the salon&apos;s clock ({zoneLabel(timeZone, instant)}). This device is on{" "}
      {zoneLabel(device, instant)}.
    </p>
  );
}
