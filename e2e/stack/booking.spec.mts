import { randomBytes } from "node:crypto";

import type { Page } from "@playwright/test";

import { bookable, expect, loseAnswer, test } from "./support.mjs";

/** What can go wrong between seeing a time and having it. */

// Not just any alert: Next announces page changes through one of its own.
const problemOn = (page: Page) => page.getByRole("main").getByRole("alert");

/** Fills in the details, and answers with an address no earlier run has used. */
const contact = async (page: Page, name: string): Promise<string> => {
  const email = `${name.toLowerCase().replace(/\W+/g, ".")}.${randomBytes(4).toString("hex")}@example.com`;
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Phone").fill("(555) 010-9100");
  await page.getByLabel(/Note for the salon/).fill("First time here.");
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(page.getByRole("heading", { name: /Check your appointment/ })).toBeVisible();
  return email;
};

test("a time somebody else takes first can be swapped for another", async ({ page, town }) => {
  const { url, startsAt } = await bookable(town, "harbor", { service: "Brow Shape", daysAhead: 7 });
  await page.goto(url);
  await page.getByRole("button", { name: "Continue" }).click();
  const email = await contact(page, "Rosa Whitfield");

  // Brow Shape has one person, so one booking is enough to lose it.
  await town.take("harbor", { service: "Brow Shape", startsAt });
  await page.getByRole("button", { name: "Book appointment" }).click();

  await expect(problemOn(page)).toContainText("Someone just took that time");
  await expect(page.getByRole("heading", { name: /When suits you/ })).toBeFocused();
  // The same day is still open in front of them, without the time that went.
  const times = page.locator("fieldset").last().getByRole("radio");
  await expect(times.first()).toBeAttached();
  await page.locator("fieldset label").last().click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Straight to the review: nothing had to be typed again.
  await expect(page.getByRole("heading", { name: /Check your appointment/ })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole("button", { name: "Book appointment" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You're booked" })).toBeFocused();
});

test("a price that has gone up is shown before anything is booked", async ({ page, town }) => {
  const { url } = await bookable(town, "harbor", { service: "Root Touch-Up", daysAhead: 6 });
  await page.goto(url);
  await page.getByRole("button", { name: "Continue" }).click();
  await contact(page, "Ines Calloway");

  const owner = await town.owner("harbor");
  const { data } = await owner.from("services").select("id, price_cents").eq("name", "Root Touch-Up").single();
  await owner.from("services").update({ price_cents: data!.price_cents + 700 }).eq("id", data!.id);
  try {
    await page.getByRole("button", { name: "Book appointment" }).click();
    await expect(problemOn(page)).toContainText(/price/i);
    const price = page.getByText(`$${(data!.price_cents + 700) / 100}`);
    await expect(price.filter({ visible: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Book appointment" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "You're booked" })).toBeVisible();
  } finally {
    await owner.from("services").update({ price_cents: data!.price_cents }).eq("id", data!.id);
  }
});

test("a lost connection while booking loses nothing, and books once", async ({ page, town }) => {
  const { url, startsAt } = await bookable(town, "harbor", { service: "Haircut", daysAhead: 8 });
  await page.goto(url);
  await page.getByRole("button", { name: "Continue" }).click();
  const email = await contact(page, "Noor Haddad");

  await loseAnswer(page);
  await page.getByRole("button", { name: "Book appointment" }).click();
  await expect(problemOn(page)).toContainText("can't tell whether that went through");
  await expect(page.getByText(email)).toBeVisible();

  await page.getByRole("button", { name: "Book appointment" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You're booked" })).toBeVisible();

  const owner = await town.owner("harbor");
  const { data } = await owner
    .from("appointments")
    .select("id, customers!inner(email)")
    .eq("customers.email", email)
    .eq("starts_at", startsAt);
  expect(data).toHaveLength(1);
});

test("another choice after a lost answer isn't passed off as booked", async ({ page, town }) => {
  const { url } = await bookable(town, "harbor", { service: "Haircut", daysAhead: 9 });
  await page.goto(url);
  const chosen = page.locator("fieldset label").filter({ has: page.locator("input:checked") });
  const first = await chosen.innerText();
  await page.getByRole("button", { name: "Continue" }).click();
  await contact(page, "Mara Lindqvist");
  await loseAnswer(page);
  await page.getByRole("button", { name: "Book appointment" }).click();
  await expect(problemOn(page)).toBeVisible();

  // They can't tell what happened, and would rather come later anyway.
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await page.locator("fieldset label").last().click();
  const second = await chosen.innerText();
  expect(second).not.toBe(first);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Book appointment" }).click();

  // The first one was booked after all, and that's what it says.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're already booked");
  await expect(page.getByText(/What you picked after that wasn't booked/)).toBeVisible();
  await expect(page.getByText(first, { exact: true })).toBeVisible();
  await expect(page.getByText(second, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Change time" })).toBeVisible();
});

test("a service taken off the menu meanwhile is given as the reason", async ({ page, town }) => {
  const { url } = await bookable(town, "harbor", { service: "Balayage", daysAhead: 4 });
  await page.goto(url);
  await expect(page.locator("fieldset label").first()).toBeVisible();

  const owner = await town.owner("harbor");
  const offer = async (online_booking: boolean) => {
    const { error } = await owner.from("services").update({ online_booking }).eq("name", "Balayage");
    expect(error).toBeNull();
  };
  await offer(false);
  try {
    await page.getByRole("button", { name: "Later dates" }).click();
    await expect(problemOn(page)).toHaveText("This service can't be booked online any more. Pick another one.");
    await expect(page.getByRole("heading", { name: /What would you like done/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Haircut/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Balayage/ })).toHaveCount(0);
  } finally {
    await offer(true);
  }
});

test("free times that don't load can be asked for again", async ({ page, town }) => {
  const { service } = await bookable(town, "harbor", { service: "Haircut", daysAhead: 3 });
  await page.route("**/availability?**", (route) => route.abort("internetdisconnected"), {
    times: 1,
  });
  await page.goto(`${town.salon("harbor").bookingPage}?service=${service}&staff=any&step=time`);
  const problem = problemOn(page);
  await expect(problem).toBeVisible();
  await problem.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("fieldset label").first()).toBeVisible();
  await expect(problemOn(page)).toHaveCount(0);
});

test("a booking that can't be read says so, and can be read again", async ({ page, town }) => {
  const booking = await town.book("harbor", { service: "Haircut" });
  const link = { booking: booking.page };
  await town.trouble(link, [{ path: "/rpc/get_booking", fail: true }]);
  await page.goto(booking.page);
  const problem = problemOn(page);
  await expect(problem).toContainText("can't show how things stand");
  // It's shown after a change too, and doesn't know what became of that.
  await expect(problem).not.toContainText(/nothing has been/i);
  // Nothing about the inside of the system.
  await expect(page.getByText(/unreachable|PGRST|503/i)).toHaveCount(0);

  await town.trouble(link, []);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You're booked" })).toBeVisible();
  await expect(problemOn(page)).toHaveCount(0);
});

test("a salon's answer turns up on the page of whoever is waiting for it", async ({
  page,
  town,
  browser,
}) => {
  const asked = await town.book("northside", { service: "Beard Trim", name: "Eli Marsh" });
  const other = await town.book("northside", { service: "Beard Trim", name: "Otis Bell" });
  const heading = page.getByRole("heading", { level: 1 });
  await page.clock.install();
  await page.goto(asked.page);
  await expect(heading).toHaveText("Waiting for the salon");
  // Nothing is emailed here, so it says how else to find out.
  await expect(page.getByText(/Open this page again/)).toBeVisible();

  const office = await browser.newContext();
  const desk = await office.newPage();
  await town.signIn(desk, "northside");
  await desk.getByRole("button", { name: "Confirm Eli Marsh" }).first().click();
  await expect(desk.getByText("Confirmed Eli Marsh")).toBeVisible();

  // A minute later, without a reload, and without taking anybody's place.
  await page.getByRole("link", { name: "Change time" }).focus();
  await page.clock.fastForward("01:20");
  await expect(heading).toHaveText("You're booked");
  await expect(page.getByRole("link", { name: "Change time" })).toBeFocused();
  await expect(page.locator("[aria-live=polite]").filter({ has: heading })).toBeVisible();

  await page.goto(other.page);
  await expect(heading).toHaveText("Waiting for the salon");
  await desk.getByRole("button", { name: "Decline Otis Bell" }).first().click();
  await desk.getByRole("dialog").getByRole("button", { name: "Decline" }).click();
  await expect(desk.getByText("Declined Otis Bell")).toBeVisible();
  await office.close();
  await page.clock.fastForward("01:20");
  await expect(heading).toHaveText("Your request was declined");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the page says how else to book", async ({ page, town }) => {
    await page.goto(town.salon("harbor").bookingPage);
    const instead = page.getByText(/Booking online needs JavaScript/);
    await expect(instead).toBeVisible();
    await expect(instead.getByRole("link")).toHaveText(["(555) 010-3100", "hello@harborandvine.example.com"]);
  });
});

test("a paused salon has no page for customers, and a preview for its owner", async ({
  page,
  town,
}) => {
  const { bookingPage } = town.salon("lumen");
  const answer = await page.goto(bookingPage);
  expect(answer?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "There's no booking page here" })).toBeVisible();

  await town.signIn(page, "lumen");
  await page.goto(bookingPage);
  await expect(page.getByRole("heading", { name: "Online booking is off" })).toBeVisible();
});
