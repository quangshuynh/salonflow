import "server-only";

import { cache } from "react";
import { cookies, headers } from "next/headers";

import {
  applyChanges,
  decodeChanges,
  encodeChanges,
  type DemoChange,
  type DemoChanges,
} from "@/features/demo/changes";
import { demoNow } from "@/features/demo/clock";
import { buildDemoSalon, type DemoSalon } from "@/features/demo/dataset";

/**
 * The demo salon as one visitor sees it: the generated one, plus whatever
 * they have changed. Reading it reads a cookie, which also keeps every page
 * that shows it from being rendered once at build time and going stale.
 */

const COOKIE = "salonflow_demo";
const LIFETIME_S = 3 * 24 * 60 * 60;

export const DEMO_FULL =
  "That's as much as the demo can remember. Reset it to start again.";

export type Demo = DemoSalon & { now: number; changes: DemoChanges | null };

async function readChanges(): Promise<DemoChanges | null> {
  return decodeChanges((await cookies()).get(COOKIE)?.value);
}

export const getDemo = cache(async (): Promise<Demo> => {
  const now = demoNow();
  const changes = await readChanges();
  const salon = buildDemoSalon(now, changes?.since);
  return { ...(changes ? applyChanges(salon, changes, now) : salon), now, changes };
});

/** Remembers a change. False when there is no room left for it. */
export async function recordDemoChange(change: DemoChange): Promise<boolean> {
  const changes = (await readChanges()) ?? { since: change.when, list: [] };
  const encoded = encodeChanges({ ...changes, list: [...changes.list, change] });
  if (!encoded) return false;

  (await cookies()).set(COOKIE, encoded, {
    httpOnly: true,
    sameSite: "lax",
    secure: (await headers()).get("x-forwarded-proto") === "https",
    path: "/",
    maxAge: LIFETIME_S,
  });
  return true;
}

export async function clearDemoChanges(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
