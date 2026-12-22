import { useSyncExternalStore } from "react";

import { isValidTimeZone } from "@/lib/time";

const never = () => () => {};
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The zone this device is set to, or null while that isn't known yet. */
export function useDeviceTimeZone(): string | null {
  const zone = useSyncExternalStore(never, deviceZone, () => null);
  return zone && isValidTimeZone(zone) ? zone : null;
}
