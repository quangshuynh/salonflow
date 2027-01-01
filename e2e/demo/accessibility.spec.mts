import { expect, test } from "@playwright/test";

import { expectNoProblems } from "../axe.mjs";

const PAGES = [
  "/",
  "/book/glow-and-co",
  "/book/nobody-here",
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

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    for (const path of PAGES) {
      test(path, async ({ page }) => {
        await page.goto(path);
        await expectNoProblems(page);
      });
    }

    test("every step of a booking, on a phone too", async ({ page }) => {
      const expectNoProblemsAnywhere = async () => {
        const wide = page.viewportSize()!;
        await expectNoProblems(page);
        await page.setViewportSize({ width: 390, height: 844 });
        await expectNoProblems(page);
        await page.setViewportSize(wide);
      };
      await page.goto("/book/glow-and-co");
      await expectNoProblemsAnywhere();
      await page.getByRole("link", { name: /Gel Manicure/ }).click();
      await expect(page.getByRole("heading", { name: /Who would you like to see/ })).toBeVisible();
      await expectNoProblemsAnywhere();

      await page.getByRole("button", { name: /Anyone available/ }).click();
      await expect(page.locator("fieldset label").first()).toBeVisible();
      await page.locator("fieldset label").first().click();
      await expectNoProblemsAnywhere();

      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Review booking" }).click();
      await expect(page.getByText("Enter your name")).toBeVisible();
      await expectNoProblemsAnywhere();

      await page.getByLabel("Name").fill("Priya Raman");
      await page.getByLabel("Email").fill("priya.raman@example.com");
      await page.getByLabel("Phone").fill("(555) 010-4411");
      await page.getByRole("button", { name: "Review booking" }).click();
      await expect(page.getByRole("heading", { name: /Check your appointment/ })).toBeVisible();
      await expectNoProblemsAnywhere();

      await page.getByRole("button", { name: "Request appointment" }).click();
      await expect(page.getByRole("heading", { name: "Request sent" })).toBeVisible();
      await expectNoProblemsAnywhere();
      await page.getByRole("link", { name: "Change time" }).click();
      await expect(page.locator("fieldset label").first()).toBeVisible();
      await expectNoProblemsAnywhere();
    });

    test("an open appointment, and booking a new one", async ({ page }) => {
      await page.goto("/calendar");
      await page.getByRole("button", { name: /, (Confirmed|Completed)$/ }).first().click();
      await expect(page.getByRole("dialog").getByRole("listitem").first()).toBeVisible();
      await expectNoProblems(page);

      await page.goto("/appointments");
      await page.getByRole("button", { name: "New appointment" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoProblems(page);
    });

    test("a button with the pointer on it", async ({ page }) => {
      await page.goto("/appointments");
      await page.getByRole("button", { name: "New appointment" }).hover();
      await expectNoProblems(page);
    });
  });
}
