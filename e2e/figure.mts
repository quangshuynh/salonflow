import type { Page } from "@playwright/test";

/** One of the numbers a page puts side by side, by what it is called. */
export async function figure(page: Page, label: string): Promise<number> {
  const box = page.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) });
  return Number((await box.locator("dd").first().innerText()).replace(/[$,%]/g, ""));
}
