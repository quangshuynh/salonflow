import { expect, test, type Page } from "@playwright/test";

import { pick } from "../pick.mjs";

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

test("nobody is promised changes that will be refused", async ({ page }) => {
  await toTimes(page);
  await page.locator("fieldset label").first().click();
  await toReview(page);
  // This afternoon, at a salon that wants a day's notice.
  await expect(page.getByText(/so once it's confirmed it can't be moved or cancelled online/)).toBeVisible();

  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await pick(page.getByRole("radio", { name: /^Friday, June 26/ }));
  await page.locator("fieldset label").first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("You can move or cancel it online until 24 hours before.")).toBeVisible();
});

test("asking for free times again keeps the keyboard's place", async ({ page }) => {
  await page.route("**/availability?**", (route) => route.abort("internetdisconnected"), {
    times: 1,
  });
  await page.goto("/book/glow-and-co");
  await page.getByRole("link", { name: /Gel Manicure/ }).click();
  await page.getByRole("button", { name: /Anyone available/ }).click();
  const dates = page.getByText("June 15 – July 12, 2026");
  await page.getByRole("button", { name: "Try again" }).press("Enter");
  await expect(page.locator("fieldset label").first()).toBeVisible();
  await expect(dates).toBeFocused();
});

test("a page left open for days still knows what today is", async ({ page }) => {
  await toTimes(page);
  await expect(page.getByRole("radio", { name: /Wednesday, June 17, today/ })).toBeAttached();
  // What the server says of the time once the weekend is over.
  await page.route("**/book/glow-and-co?**", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const monday = Date.parse("2026-06-22T20:00:00Z");
    await route.fulfill({ response, body: body.replaceAll(/"now":\d+/g, `"now":${monday}`) });
  });
  await page.evaluate(() => {
    const later = Date.now() + 16 * 60_000;
    Date.now = () => later;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByRole("radio", { name: /Monday, June 22, today/ })).toBeAttached();
  // Last week's page of dates went with it.
  await expect(page.getByText("June 22 – July 19, 2026")).toBeVisible();
});
