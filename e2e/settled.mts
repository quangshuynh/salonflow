import type { Page } from "@playwright/test";

/** Waits until nothing is moving or fading. Something may leave while it does. */
export const settled = (page: Page) =>
  page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    // What was just opened starts to move in the frame after.
    await frame();
    await frame();
    for (;;) {
      const moving = document.getAnimations().filter(({ playState }) => playState === "running");
      if (moving.length === 0) return;
      await Promise.allSettled(moving.map(({ finished }) => finished));
      await frame();
    }
  });
