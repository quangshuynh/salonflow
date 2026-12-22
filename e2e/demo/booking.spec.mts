import { expect, test, type Page } from "@playwright/test";

/** Booking as a customer who takes detours. The clock stands at 1 PM on a Wednesday. */

async function toTimes(page: Page, service = /Gel Manicure/) {
  await page.goto("/book/glow-and-co");
  await page.getByRole("link", { name: service }).click();
  await page.getByRole("button", { name: /Anyone available/ }).click();
  await expect(page.locator("fieldset label").first()).toBeVisible();
}

async function toReview(page: Page) {
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Name").fill("Rosa Whitfield");
  await page.getByLabel("Email").fill("rosa.whitfield@example.com");
  await page.getByLabel("Phone").fill("(555) 010-9100");
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(page.getByRole("heading", { name: /Check your appointment/ })).toBeVisible();
}

test("going back after booking leads to the booking, not to an empty form", async ({ page }) => {
  await toTimes(page);
  await page.locator("fieldset label").first().click();
  await toReview(page);
  await page.getByRole("button", { name: "Request appointment" }).click();
  const sent = page.getByRole("heading", { level: 1, name: "Request sent" });
  await expect(sent).toBeVisible();
  const booking = page.url().split("?")[0];

  await page.goBack();
  await expect(page.getByRole("heading", { name: "Your request is sent" })).toBeFocused();
  await expect(page.getByLabel("Name")).toHaveCount(0);
  await page.getByRole("link", { name: "See your appointment" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Waiting for the salon" })).toBeVisible();
  expect(page.url()).toBe(booking);

  // Or they do want another one.
  await page.goBack();
  await page.getByRole("button", { name: "Book another" }).click();
  await expect(page.getByRole("heading", { name: /What would you like done/ })).toBeFocused();
  await page.getByRole("link", { name: /Classic Pedicure|Gel Manicure/ }).first().click();
  await expect(page.getByRole("heading", { name: /Who would you like|When suits you/ })).toBeVisible();
});
