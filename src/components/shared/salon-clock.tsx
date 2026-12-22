"use client";

import { createContext, useCallback, useContext, useSyncExternalStore } from "react";

import type { SalonClock } from "@/features/settings/queries";
import { MINUTE_MS } from "@/lib/time";

/**
 * The salon's time zone and the current time, for anything shown on its
 * clock. Browsers sit in whatever zone their owner does, and a page rendered
 * on the server has to match the one hydrated in the browser, so neither may
 * reach for `new Date()` on its own.
 */

const ClockContext = createContext<SalonClock | null>(null);

export function SalonClockProvider({
  clock,
  children,
}: {
  clock: SalonClock;
  children: React.ReactNode;
}) {
  return <ClockContext value={clock}>{children}</ClockContext>;
}

function useClock(): SalonClock {
  const clock = useContext(ClockContext);
  if (!clock) throw new Error("useNow and useTimeZone need a SalonClockProvider");
  return clock;
}

export function useTimeZone(): string {
  return useClock().timeZone;
}

const toMinute = (instant: number) => Math.floor(instant / MINUTE_MS) * MINUTE_MS;

function subscribe(onChange: () => void) {
  // Checked often and rounded down, so a laptop waking up catches up quickly.
  const timer = setInterval(onChange, 10_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/** The current instant to the minute, kept up to date. */
export function useNow(): number {
  const { now, offset } = useClock();
  return useSyncExternalStore(
    subscribe,
    useCallback(() => toMinute(Date.now() + offset), [offset]),
    useCallback(() => toMinute(now), [now])
  );
}
