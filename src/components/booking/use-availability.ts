"use client";

import { useEffect, useState } from "react";

import type { Availability } from "@/features/booking/types";
import type { LocalDate } from "@/lib/time";

const PATIENCE_MS = 15_000;

/** "gone" is for what can't be booked at all: asking again is no use. */
type Outcome = Availability | "gone" | "failed";

async function load(url: string, signal: AbortSignal): Promise<Outcome> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (response.status === 404) return "gone";
  return response.ok ? response.json() : "failed";
}

/**
 * The free times at an address, asked for again once the day is over. The
 * last answer stays available while the next one loads, so the calendar fades
 * instead of vanishing.
 */
export function useAvailability(url: string, today: LocalDate) {
  const [round, setRound] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; outcome: Outcome } | null>(null);
  const key = `${round} ${today} ${url}`;

  useEffect(() => {
    const controller = new AbortController();
    let left = false;
    const timer = setTimeout(() => controller.abort(), PATIENCE_MS);
    load(url, controller.signal)
      .then((outcome) => setAnswer({ key, outcome }))
      .catch(() => {
        if (!left) setAnswer({ key, outcome: "failed" });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      left = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, url]);

  const settled = answer?.key === key;
  const outcome = answer?.outcome;
  return {
    availability: typeof outcome === "object" ? outcome : null,
    loading: !settled,
    failed: settled && outcome === "failed",
    gone: settled && outcome === "gone",
    /** Asks again, whatever the last answer was. */
    reload: () => setRound((count) => count + 1),
  };
}
