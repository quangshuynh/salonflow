"use client";

import { useEffect, useState } from "react";

import type { Availability } from "@/features/booking/types";

const PATIENCE_MS = 15_000;

type Answer = { key: string; data: Availability | null };

async function load(url: string, signal: AbortSignal): Promise<Availability> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`Availability answered ${response.status}`);
  return response.json();
}

/**
 * The free times at an address. The last answer stays available while the
 * next one loads, so the calendar fades instead of vanishing.
 */
export function useAvailability(url: string) {
  const [round, setRound] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const key = `${round} ${url}`;

  useEffect(() => {
    const controller = new AbortController();
    let left = false;
    const timer = setTimeout(() => controller.abort(), PATIENCE_MS);
    load(url, controller.signal)
      .then((data) => setAnswer({ key, data }))
      .catch(() => {
        if (!left) setAnswer({ key, data: null });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      left = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, url]);

  const settled = answer?.key === key;
  return {
    availability: answer?.data ?? null,
    loading: !settled,
    failed: settled && answer.data === null,
    /** Asks again, whatever the last answer was. */
    reload: () => setRound((count) => count + 1),
  };
}
