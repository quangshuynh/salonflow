import { expect, test, type Browser, type Page } from "@playwright/test";

import { pick } from "../pick.mjs";
import { settled } from "../settled.mjs";

/**
 * Takes the pictures in docs/images: one booking from the customer's phone to
 * the salon's reports, then the pages the README shows. They come from the
 * demo on its fixed clock, so what changes in one is what changed in the app.
 *
 *   npm run pictures
 */
const take = async (page: Page, name: string) => {
  await settled(page);
  await page.screenshot({ path: `docs/images/${name}.png` });
};
const open = (browser: Browser, width: number, height: number, deviceScaleFactor: number) =>
  browser.newPage({ viewport: { width, height }, deviceScaleFactor, colorScheme: "light" });

test("the pictures in the docs", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const phone = await open(browser, 390, 844, 2);
  const at = (path: string) => new URL(path, baseURL).href;

  // A customer books.
  await phone.goto(at("/book/glow-and-co"));
  await take(phone, "booking-1-service");
  await phone.getByRole("link", { name: /Blowout & Style/ }).click();
  await phone.getByRole("button", { name: /Anyone available/ }).click();
  await pick(phone.getByRole("radio", { name: "3:30 PM" }));
  await phone.getByRole("heading", { name: /When suits you/ }).scrollIntoViewIfNeeded();
  await take(phone, "booking-2-time");
  await phone.getByRole("button", { name: "Continue" }).click();
  await phone.getByLabel("Name").fill("Priya Raman");
  await phone.getByLabel("Email").fill("priya.raman@example.com");
  await phone.getByLabel("Phone").fill("(555) 010-4411");
  await phone.getByLabel(/Note for the salon/).fill("Growing out a fringe.");
  await phone.getByRole("button", { name: "Review booking" }).click();
  await expect(phone.getByRole("heading", { name: /Check your appointment/ })).toBeFocused();
  await take(phone, "booking-3-review");
  await phone.getByRole("button", { name: "Request appointment" }).click();
  await expect(phone.getByRole("heading", { level: 1, name: "Request sent" })).toBeFocused();
  await take(phone, "booking-4-sent");

  // The owner finds it. In the demo a booking belongs to the browser that made it.
  const { cookies } = await phone.context().storageState();
  const desk = await open(browser, 1280, 860, 1.5);
  await desk.context().addCookies(cookies);
  await desk.goto(at("/dashboard"));
  await take(desk, "dashboard-overview");
  await desk.getByRole("button", { name: "Confirm Priya Raman" }).click();
  await expect(desk.getByText("Confirmed Priya Raman")).toBeVisible();

  await desk.goto(at("/calendar"));
  await take(desk, "calendar-day");
  await desk.getByRole("button", { name: /^Priya Raman, Blowout & Style/ }).click();
  const panel = desk.getByRole("dialog");
  await expect(panel.getByRole("region", { name: "History" }).getByRole("listitem")).toHaveCount(2);
  await take(desk, "appointment-panel");
  await panel.getByRole("button", { name: "Mark completed" }).click();
  await expect(panel.getByText("Completed", { exact: true })).toBeVisible();

  // And it counts.
  await panel.getByRole("link", { name: "Priya Raman" }).click();
  await expect(desk.getByRole("heading", { level: 1, name: "Priya Raman" })).toBeVisible();
  await take(desk, "customer-history");
  await desk.goto(at("/reports"));
  await take(desk, "reports-overview");

  // The rest of what the README shows.
  await desk.goto(at("/calendar?view=week"));
  await take(desk, "calendar-week");
  await desk.goto(at("/customers"));
  await take(desk, "customers-list");
  await desk.goto(at("/"));
  await take(desk, "marketing-home");
});
