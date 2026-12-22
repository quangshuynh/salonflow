import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * What axe can tell by itself: contrast, names, labels, structure. It finds
 * perhaps a third of what can be wrong; keyboard.spec.mts and the focus
 * checks elsewhere cover some of the rest.
 */
async function expectNoProblems(page: Page) {
  // Colours are measured, so wait until nothing is fading in.
  await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)));
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(" | ")}`)
  ).toEqual([]);
}

const PAGES = [
  "/",
  "/login",
  "/signup",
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

    test("every step of a booking", async ({ page }) => {
      await page.goto("/book/glow-and-co");
      await page.getByRole("link", { name: /Gel Manicure/ }).click();
      await expect(page.getByRole("heading", { name: /Who would you like to see/ })).toBeVisible();
      await expectNoProblems(page);

      await page.getByRole("button", { name: /Anyone available/ }).click();
      await expect(page.locator("fieldset label").first()).toBeVisible();
      await page.locator("fieldset label").first().click();
      await expectNoProblems(page);

      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Review booking" }).click();
      await expect(page.getByText("Enter your name")).toBeVisible();
      await expectNoProblems(page);

      await page.getByLabel("Name").fill("Priya Raman");
      await page.getByLabel("Email").fill("priya.raman@example.com");
      await page.getByLabel("Phone").fill("(555) 010-4411");
      await page.getByRole("button", { name: "Review booking" }).click();
      await expect(page.getByRole("heading", { name: /Check your appointment/ })).toBeVisible();
      await expectNoProblems(page);

      await page.getByRole("button", { name: "Request appointment" }).click();
      await expect(page.getByRole("heading", { name: "Request sent" })).toBeVisible();
      await expectNoProblems(page);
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
  });
}
