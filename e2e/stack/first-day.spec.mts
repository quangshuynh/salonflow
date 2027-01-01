import { randomBytes } from "node:crypto";

import type { Page } from "@playwright/test";

import { addDays, todayIn, toZoned } from "../../src/lib/time";
import { figure } from "../figure.mjs";
import { pick } from "../pick.mjs";
import { expect, test } from "./support.mjs";

/**
 * From nothing to the first takings: whatever a new salon needs has to be
 * reachable from the list on its dashboard, in the order it is given, and
 * what a customer then books has to come out right at the other end.
 */
const HOME = "America/Halifax";
const DAY = 24 * 60 * 60 * 1000;
test.use({ timezoneId: HOME, actionTimeout: 10_000 });

/** The comma is part of a day's name there, and keeps January 2 from being January 23. */
const tomorrow = () =>
  new Date(`${addDays(todayIn(HOME, Date.now()), 1)}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

async function signUp(page: Page, salon: string, who: { email: string; password: string }) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Rosa Whitfield");
  await page.getByLabel("Salon name").fill(salon);
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Password").fill(who.password);
  await page.getByRole("button", { name: "Create account" }).click();
}

test("a new salon gets from signing up to its first takings", async ({ page, town, browser }) => {
  test.setTimeout(90_000);
  const { email, password } = town.newcomer();
  const address = `tide-and-timber-${randomBytes(3).toString("hex")}`;
  const setup = page.getByRole("region", { name: "Get ready for bookings" });
  const done = (text: string) => expect(setup.getByText(text)).toBeVisible();
  const form = page.getByRole("dialog");

  await test.step("signing up sets the clock", async () => {
    await signUp(page, "Tide & Timber", { email, password });
    await done("1 of 5 done");
  });

  await test.step("opening hours", async () => {
    await setup.getByRole("link", { name: "Set your opening hours" }).click();
    const hours = page.getByRole("region", { name: "Opening hours" });
    // Most weeks are close to this one, and adding six days by hand is tedious.
    await hours.getByRole("button", { name: "Start with Monday to Saturday, 9 to 6" }).click();
    await expect(hours.getByLabel("Monday from")).toBeFocused();
    await expect(hours.getByLabel("Saturday to")).toHaveValue("18:00");
    await hours.getByRole("button", { name: "Add hours on Sunday" }).click();
    // Closed for a moment before it opens, which nobody means.
    await hours.getByLabel("Monday from").fill("10:00");
    await hours.getByLabel("Monday to").fill("09:00");
    await hours.getByRole("button", { name: /^Save/ }).click();
    await expect(hours.getByLabel("Monday to")).toHaveAccessibleDescription(/after/i);
    await hours.getByLabel("Monday to").fill("16:00");
    await hours.getByRole("button", { name: "Copy to other days" }).click();
    await expect(hours.getByLabel("Sunday to")).toHaveValue("16:00");
    // Evenings get added on their own, right where the day leaves off.
    await hours.getByRole("button", { name: "Add another on Monday" }).click();
    await expect(hours.getByLabel("Monday from 2")).toHaveValue("16:00");
    await hours.getByLabel("Monday to 2").fill("19:00");
    const save = hours.getByRole("button", { name: /^Save/ });
    await save.press("Enter");
    await expect(page.getByText("Saved your opening hours")).toBeVisible();
    // It is one stretch from then on, and the keyboard stays where it was.
    await expect(hours.getByLabel("Monday to", { exact: true })).toHaveValue("19:00");
    await expect(save).toBeFocused();
  });

  await test.step("a service", async () => {
    await page.goto("/dashboard");
    await done("2 of 5 done");
    await setup.getByRole("link", { name: "Add your services" }).click();
    await page.getByRole("button", { name: "New service" }).first().click();
    await form.getByLabel("Name").fill("Sea Salt Facial");
    await form.getByRole("button", { name: "Add to menu" }).click();
    await expect(form.getByRole("combobox", { name: "Category" })).toHaveAccessibleDescription(/./);
    await form.getByRole("combobox", { name: "Category" }).click();
    await page.getByRole("option", { name: "Spa" }).click();
    await form.getByLabel("Length in minutes").fill("50");
    await form.getByLabel("Price in dollars").fill("84.50");
    await form.getByRole("button", { name: "Add to menu" }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("main").getByText("Sea Salt Facial").first()).toBeVisible();
  });

  await test.step("somebody to do it", async () => {
    await page.goto("/dashboard");
    await done("3 of 5 done");
    await setup.getByRole("link", { name: "Add your team" }).click();
    await page.getByRole("button", { name: "New team member" }).first().click();
    await form.getByLabel("Name").fill("Ola Brandt");
    await form.getByRole("combobox", { name: "Role" }).click();
    await page.getByRole("option").first().click();
    await expect(form.getByRole("checkbox", { name: /Sea Salt Facial/ })).toBeChecked();
    await form.getByRole("button", { name: "Add to team" }).click();
    await expect(form).toHaveCount(0);
  });

  await test.step("a page for customers", async () => {
    await page.goto("/dashboard");
    await done("4 of 5 done");
    await setup.getByRole("link", { name: "Turn on online booking" }).click();
    const online = page.getByRole("region", { name: "Online booking" });
    await online.getByRole("switch", { name: "Take bookings online" }).click();
    await online.getByLabel("Page address").fill(address);
    await online.getByRole("button", { name: /^Save/ }).click();
    await expect(page.getByText("Online booking is on")).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(setup).toHaveCount(0);
  });

  await test.step("a customer three time zones away books on the salon's clock", async () => {
    const away = await browser.newContext({ timezoneId: "America/Vancouver" });
    const customer = await away.newPage();
    await customer.goto(`/book/${address}`);
    await customer.getByRole("link", { name: /Sea Salt Facial/ }).click();
    // With a team of one there is nobody to choose between.
    await expect(customer.getByRole("heading", { name: /When suits you/ })).toBeVisible();
    await pick(customer.getByRole("radio", { name: `${tomorrow()},` }));
    await pick(customer.getByRole("radio", { name: "10:00 AM" }));
    await customer.getByRole("button", { name: "Continue" }).click();
    await customer.getByLabel("Name").fill("June Park");
    await customer.getByLabel("Email").fill("june.park@example.com");
    await customer.getByLabel("Phone").fill("(555) 010-7001");
    await customer.getByRole("button", { name: "Review booking" }).click();
    await customer.getByRole("button", { name: "Book appointment" }).click();
    await expect(customer.getByRole("heading", { level: 1, name: "You're booked" })).toBeVisible();
    for (const text of ["10:00 AM", "50 min", "$84.50", /Times are on the salon's clock/]) {
      await expect(customer.getByRole("main")).toContainText(text);
    }
    await away.close();
  });

  await test.step("and the owner finds it", async () => {
    await page.goto("/appointments");
    await page.getByRole("button", { name: /June Park/ }).click();
    await expect(form.getByText("10:00 – 10:50 AM")).toBeVisible();
    await expect(form.getByText("Sea Salt Facial with Ola Brandt")).toBeVisible();
    await expect(form.getByRole("button", { name: "Mark completed" })).toHaveCount(0);
  });

  await test.step("the day comes, and the visit counts", async () => {
    // Rather than wait for tomorrow, make it yesterday.
    const owner = await town.owner({ email, password });
    const { data: visit } = await owner
      .from("appointments")
      .select("id, starts_at, ends_at")
      .single();
    const earlier = (instant: string) => new Date(Date.parse(instant) - 2 * DAY).toISOString();
    const { error } = await owner
      .from("appointments")
      .update({ starts_at: earlier(visit!.starts_at), ends_at: earlier(visit!.ends_at) })
      .eq("id", visit!.id);
    expect(error).toBeNull();
    const { date } = toZoned(Date.parse(earlier(visit!.starts_at)), HOME);

    await page.goto(`/calendar?date=${date}`);
    await page.getByRole("button", { name: /^June Park, Sea Salt Facial.*Confirmed$/ }).click();
    await form.getByRole("button", { name: "Mark completed" }).click();
    await expect(form.getByText("Completed", { exact: true })).toBeVisible();

    await form.getByRole("link", { name: "June Park" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "June Park" })).toBeVisible();
    expect(await figure(page, "Visits")).toBe(1);
    expect(await figure(page, "Spent")).toBe(84.5);

    await page.goto("/reports?days=7");
    expect(await figure(page, "Takings")).toBe(84.5);
    expect(await figure(page, "Visits")).toBe(1);
    expect(await figure(page, "Booked online")).toBe(100);
    const services = page.getByRole("row", { name: /Sea Salt Facial/ });
    await expect(services).toContainText("$84.50");
  });
});

test.describe("in a browser that tells nobody where it is", () => {
  test.use({ timezoneId: "UTC" });

  test("a salon chooses its clock before anyone can book on it", async ({ page, town }) => {
    const newcomer = town.newcomer();
    await signUp(page, "Slow Sundays", newcomer);
    await expect(page.getByText("0 of 5 done")).toBeVisible();
    await page.goto("/settings");
    const section = (name: string) => page.getByRole("region", { name });
    const save = (name: string) => section(name).getByRole("button", { name: /^Save/ });

    const online = section("Online booking");
    await online.getByRole("switch", { name: "Take bookings online" }).click();
    const address = `slow-sundays-${randomBytes(3).toString("hex")}`;
    await online.getByLabel("Page address").fill(address);
    await save("Online booking").click();
    await expect(online.getByRole("alert")).toContainText("Choose your time zone first");

    const city = section("Time zone").getByLabel("City");
    await expect(city).toHaveValue("");
    await expect(section("Time zone").getByRole("button", { name: /^Use/ })).toHaveCount(0);
    await city.selectOption("America/Halifax");
    await save("Time zone").press("Enter");
    await expect(page.getByText("Saved your time zone")).toBeVisible();
    await expect(save("Time zone")).toBeFocused();

    // What was typed further down is still there to be saved.
    await save("Online booking").click();
    await expect(page.getByText("Online booking is on")).toBeVisible();
    await expect(online.getByLabel("Page address")).toHaveValue(address);

    const email = section("Customer email");
    await email.getByRole("combobox", { name: "Remind customers" }).click();
    await page.getByRole("option", { name: "2 days before" }).click();
    await save("Customer email").press("Enter");
    await expect(page.getByText("Saved your reminder")).toBeVisible();
    await expect(save("Customer email")).toBeFocused();
    await page.reload();
    await expect(email.getByRole("combobox", { name: "Remind customers" })).toHaveText(/2 days/);
  });
});
