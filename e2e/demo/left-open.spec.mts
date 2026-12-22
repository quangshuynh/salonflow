import { expect, test, type Page } from "@playwright/test";

/** Screens that stay open all day at the front desk, whatever the connection does. */

/** As if so much time had gone by with the page in front of somebody. */
const later = (page: Page) => page.clock.fastForward("01:20");

async function bookOnline(page: Page, name: string) {
  await page.goto("/book/glow-and-co");
  await page.getByRole("link", { name: /Gel Manicure/ }).click();
  await page.getByRole("button", { name: /Anyone available/ }).click();
  await page.locator("fieldset label").first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill("left.open@example.com");
  await page.getByLabel("Phone").fill("(555) 010-4490");
  await page.getByRole("button", { name: "Review booking" }).click();
  await page.getByRole("button", { name: "Request appointment" }).click();
  await expect(page.getByRole("heading", { name: "Request sent" })).toBeVisible();
}

test("a booking made online turns up without a reload", async ({ page, context }) => {
  await page.clock.install();
  await page.goto("/dashboard");
  const request = page.getByRole("button", { name: "Confirm Petra Lindholm" });
  await expect(page.getByRole("button", { name: /^Confirm / }).first()).toBeVisible();
  await expect(request).toHaveCount(0);

  const customer = await context.newPage();
  await bookOnline(customer, "Petra Lindholm");
  await customer.close();
  await later(page);
  await expect(request).toBeVisible();
});

test("a connection that drops for a while takes nothing away", async ({ page, context }) => {
  await page.clock.install();
  await page.goto("/calendar");
  const visits = page.getByRole("button", { name: /, (Confirmed|Completed)$/ });
  await expect(visits.first()).toBeVisible();
  const shown = await visits.count();

  await context.setOffline(true);
  await later(page);
  await later(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await visits.count()).toBe(shown);

  // And it carries on by itself once there is a connection again.
  await context.setOffline(false);
  const refreshed = page.waitForRequest((request) => request.url().includes("_rsc="));
  await later(page);
  await refreshed;
});

test("a form that is being filled in is left alone", async ({ page, context }) => {
  await page.clock.install();
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "New appointment" }).click();
  const note = page.getByRole("dialog").getByLabel(/Note/);
  await note.fill("Bringing her sister along.");

  await context.setOffline(true);
  await later(page);
  await later(page);
  await expect(note).toHaveValue("Bringing her sister along.");
});
