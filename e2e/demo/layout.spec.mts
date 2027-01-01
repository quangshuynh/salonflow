import { expect, test } from "@playwright/test";

import { expectToFit } from "../layout.mjs";
import { pick } from "../pick.mjs";

/**
 * A small phone, a usual one, a tablet held upright and on its side, and a
 * laptop. The sidebar takes 256 pixels from the last three, so a page has
 * less room on the first tablet than the window's width suggests.
 */
const WIDTHS = [320, 390, 820, 1024, 1280];
const PAGES = [
  "/",
  "/book/glow-and-co",
  "/dashboard",
  "/calendar",
  "/calendar?view=week",
  "/appointments",
  "/customers",
  "/staff",
  "/services",
  "/reports",
  "/settings",
];

for (const width of WIDTHS) {
  test.describe(`${width} pixels wide`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const path of PAGES) {
      test(path, async ({ page }) => {
        await page.goto(path);
        await expectToFit(page);
      });
    }

    test("every step of a booking, and changing it", async ({ page }) => {
      const step = async (heading: RegExp) => {
        await expect(page.getByRole("heading", { name: heading })).toBeVisible();
        await expectToFit(page);
      };
      await page.goto("/book/glow-and-co");
      await page.getByRole("link", { name: /Blowout & Style/ }).click();
      await step(/Who would you like/);
      // The longest name on the menu, which only one person does.
      await page.goBack();
      await page.getByRole("link", { name: /Men's Cut & Beard Trim/ }).click();
      await step(/When suits you/);
      await pick(page.getByRole("radio", { name: /M$/ }).last());
      await expectToFit(page);
      await page.getByRole("button", { name: "Continue" }).click();
      await step(/Your details/);
      await page.getByLabel("Name").fill("Maximiliana Featherstonehaugh");
      await page.getByLabel("Email").fill("maximiliana.featherstonehaugh@example.com");
      await page.getByLabel("Phone").fill("(555) 010-4411");
      await page.getByRole("button", { name: "Review booking" }).click();
      await step(/Check your appointment/);
      await page.getByRole("button", { name: "Request appointment" }).click();
      await step(/Request sent/);
      await page.getByRole("link", { name: "Change time" }).click();
      await step(/Change your appointment/);
    });

    test("one customer and one member of staff", async ({ page }) => {
      for (const path of ["/customers", "/staff"]) {
        await page.goto(path);
        await page.getByRole("main").locator(`a[href^="${path}/"]:visible`).first().click();
        await page.waitForURL(`**${path}/*`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expectToFit(page);
      }
    });

    test("forms", async ({ page }) => {
      for (const [path, button] of [
        ["/appointments", "New appointment"],
        ["/customers", "New customer"],
        ["/staff", "New team member"],
        ["/services", "New service"],
        ["/settings", "Add closed days"],
      ]) {
        await page.goto(path);
        await page.getByRole("button", { name: button }).first().click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await expectToFit(page);
      }
    });

    test("an appointment, and moving it", async ({ page }) => {
      await page.goto("/appointments");
      await page.getByRole("button", { name: /Confirmed/ }).last().click();
      const panel = page.getByRole("dialog");
      await expect(panel.getByRole("region", { name: "History" }).getByRole("listitem").first()).toBeVisible();
      await expectToFit(page);
      await panel.getByRole("button", { name: "Move" }).click();
      await expect(panel.getByRole("button", { name: "Move appointment" })).toBeVisible();
      await expectToFit(page);
    });
  });
}
