import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/**
 * What axe can tell by itself: contrast, names, labels, structure. It finds
 * perhaps a third of what can be wrong; keyboard.spec.mts and the focus
 * checks elsewhere cover some of the rest.
 */
export async function expectNoProblems(page: Page) {
  // Colours are measured, so wait until nothing is fading in.
  await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)));
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(" | ")}`)
  ).toEqual([]);
}
