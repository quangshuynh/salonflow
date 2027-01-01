import { expect, type Locator } from "@playwright/test";

/**
 * Picks a day or a time the way people do, by what is drawn around it. It is
 * ticked once the address says so, which can be a moment after the click.
 */
export async function pick(radio: Locator) {
  await radio.locator("xpath=ancestor::label").click();
  await expect(radio).toBeChecked();
}
