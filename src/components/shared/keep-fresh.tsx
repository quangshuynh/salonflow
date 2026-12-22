"use client";

import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";

import { MINUTE_MS } from "@/lib/time";

const LOOK_EVERY_MS = 15_000;
const PATIENCE_MS = 10_000;

/** Somebody is busy with something that mustn't change under their hands. */
const inUse = () =>
  document.querySelector('[role="dialog"], [role="alertdialog"]') !== null ||
  document.activeElement?.matches("input:not([type=radio]), textarea") === true;

/**
 * Fetches the page's data again once the server is known to answer. A refresh
 * that fails makes the router load the whole page anew, and without a
 * connection that is the browser's own error page, in place of one that was
 * still good to read. Says whether it did.
 */
export function useSafeRefresh() {
  const router = useRouter();
  return useCallback(
    async (stillWanted: () => boolean = () => true): Promise<boolean> => {
      try {
        const signal = AbortSignal.timeout(PATIENCE_MS);
        const { ok } = await fetch("/up", { cache: "no-store", signal });
        if (!ok || !stillWanted()) return false;
      } catch {
        return false;
      }
      router.refresh();
      return true;
    },
    [router]
  );
}

/**
 * Fetches the page again every so often while it is being looked at, and when
 * somebody comes back to it, so that what others do turns up by itself.
 */
export function KeepFresh({ everyMs = MINUTE_MS }: { everyMs?: number }) {
  const refresh = useSafeRefresh();
  useEffect(() => {
    let last = Date.now();
    let asking = false;
    let left = false;
    const wanted = () => !left && document.visibilityState === "visible" && !inUse();

    const look = async () => {
      if (asking || Date.now() - last < everyMs || !wanted()) return;
      asking = true;
      if (await refresh(wanted)) last = Date.now();
      asking = false;
    };
    const timer = setInterval(look, LOOK_EVERY_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      left = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [everyMs, refresh]);
  return null;
}
