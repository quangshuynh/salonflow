import { expect, test, type Page } from "@playwright/test";

import { figure } from "../figure.mjs";
import { pick } from "../pick.mjs";

/**
 * From somebody finding the salon's page to the money showing in its reports.
 * The demo's clock stands at 1 PM on Wednesday, June 17, 2026 in Los Angeles
 * (see playwright.config.ts), so every run books the same afternoon.
 */

test("a booking reaches the calendar, the customer's history and the reports", async ({ page }) => {
  await page.goto("/reports?days=7");
  const takings = await figure(page, "Takings");
  const visits = await figure(page, "Visits");

  // A customer books on the salon's page.
  await page.goto("/book/glow-and-co");
  await page.getByRole("link", { name: /Blowout & Style/ }).click();
  await page.getByRole("button", { name: /Anyone available/ }).click();
  await pick(page.getByRole("radio", { name: "3:30 PM" }));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Name").fill("Priya Raman");
  await page.getByLabel("Email").fill("priya.raman@example.com");
  await page.getByLabel("Phone").fill("(555) 010-4411");
  await page.getByLabel(/Note for the salon/).fill("Growing out a fringe.");
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(page.getByRole("heading", { name: /Check your appointment/ })).toBeFocused();
  await page.getByRole("button", { name: "Request appointment" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Request sent" })).toBeFocused();
  const ownPage = page.url().replace(/\?.*/, "");

  // The owner finds the request waiting, and says yes.
  await page.goto("/dashboard");
  const requests = page.getByRole("region", { name: /to answer/ });
  await expect(requests.getByText("(first visit)").first()).toBeVisible();
  await requests.getByRole("button", { name: "Confirm Priya Raman" }).click();
  await expect(page.getByText("Confirmed Priya Raman")).toBeVisible();
  await expect(requests.getByRole("button", { name: "Confirm Priya Raman" })).toHaveCount(0);

  await page.goto(ownPage);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're booked");

  // It's on the calendar. They come in, and it's marked done.
  await page.goto("/calendar");
  await page
    .getByRole("button", { name: /^Priya Raman, Blowout & Style, 3:30.*Confirmed$/ })
    .click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText("Growing out a fringe.")).toBeVisible();
  await panel.getByRole("button", { name: "Mark completed" }).click();
  await expect(panel.getByText("Completed", { exact: true })).toBeVisible();
  await expect(panel.getByRole("region", { name: "History" }).getByRole("listitem")).toHaveCount(3);

  // Their page and the reports have it.
  await panel.getByRole("link", { name: "Priya Raman" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Priya Raman" })).toBeVisible();
  expect(await figure(page, "Visits")).toBe(1);
  expect(await figure(page, "Spent")).toBe(40);
  // Done ahead of time, it is behind them all the same.
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByRole("button", { name: /Blowout & Style/ })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Coming up" })).toContainText("Nothing booked.");

  await page.goto("/reports?days=7");
  expect(await figure(page, "Takings")).toBe(takings + 40);
  expect(await figure(page, "Visits")).toBe(visits + 1);
});

test("somebody else's demo is their own, and one's own can be started over", async ({
  page,
  browser,
}) => {
  const waiting = (where: Page) => where.getByRole("heading", { name: /requests? to answer/ });
  await page.goto("/dashboard");
  const before = await waiting(page).innerText();
  await page.getByRole("button", { name: /^Confirm / }).first().click();
  await expect(waiting(page)).not.toHaveText(before);

  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await other.goto("/dashboard");
  await expect(waiting(other)).toHaveText(before);
  await elsewhere.close();

  await page.getByRole("button", { name: "Demo data" }).click();
  await page.getByRole("button", { name: "Undo everything I changed" }).click();
  await expect(waiting(page)).toHaveText(before);
});

test("the demo says so when it won't keep something", async ({ page }) => {
  await page.goto("/customers");
  await page.getByRole("button", { name: "New customer" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Name").fill("Only Here");
  await form.getByLabel("Email").fill("only.here@example.com");
  await form.getByLabel("Phone").fill("(555) 010-4412");
  await form.getByRole("button", { name: "Add customer" }).click();
  await expect(form.getByRole("alert")).toContainText("Demo mode");
  await expect(form.getByLabel("Name")).toHaveValue("Only Here");
});
