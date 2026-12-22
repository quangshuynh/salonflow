/**
 * The demo's idea of now. SALONFLOW_DEMO_CLOCK pins it to an instant, from
 * which it runs on normally, so that screenshots and browser tests show the
 * same salon on the same day whenever they are made. Only the demo reads it.
 */

const startedAt = Date.now();

/** How far the demo's clock is ahead of the real one; normally not at all. */
export function demoOffset(): number {
  const pinned = Date.parse(process.env.SALONFLOW_DEMO_CLOCK ?? "");
  return Number.isNaN(pinned) ? 0 : pinned - startedAt;
}

export function demoNow(): number {
  return Date.now() + demoOffset();
}
