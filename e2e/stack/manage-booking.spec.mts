import { readFile } from "node:fs/promises";

import { expect, loseAnswer, test } from "./support.mjs";

test("cancelling shows that it's cancelled, there and then", async ({ page, town }) => {
  const booking = await town.book("harbor", { service: "Haircut" });
  await page.goto(booking.page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're booked");

  await page.getByRole("button", { name: "Cancel appointment" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel this appointment?" });
  await expect(dialog.getByRole("button", { name: "Keep it" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel appointment" }).click();

  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("This appointment is cancelled");
  await expect(heading).toBeFocused();
  await expect(page.getByRole("button", { name: "Cancel appointment" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Change time" })).toHaveCount(0);

  await page.getByRole("link", { name: "Book another time" }).click();
  await expect(page.getByRole("heading", { name: /Who would you like to see/ })).toBeVisible();
});

test("a cancellation whose answer got lost shows as what it is", async ({ page, town }) => {
  const booking = await town.book("harbor", { service: "Haircut" });
  await page.goto(booking.page);
  await page.getByRole("button", { name: "Cancel appointment" }).click();
  await loseAnswer(page);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Cancel appointment" }).click();

  // The page finds out by itself, instead of asking them to try again.
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("This appointment is cancelled");
  await expect(dialog).toHaveCount(0);
  await expect(heading).toBeFocused();
});

test("a cancellation that never got there can be sent again", async ({ page, town }) => {
  const booking = await town.book("harbor", { service: "Haircut" });
  await page.goto(booking.page);
  await page.getByRole("button", { name: "Cancel appointment" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Cancel appointment" });
  await page.route("**/*", (route) => route.abort("internetdisconnected"));
  await confirm.click();
  await expect(dialog.getByRole("alert")).toContainText("can't tell whether that went through");
  // Still offline, and still the page they were on.
  await expect(page.getByRole("heading", { level: 1, includeHidden: true })).toHaveText("You're booked");

  await page.unroute("**/*");
  await confirm.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This appointment is cancelled");
});

test("moving goes back to the appointment, at its new time", async ({ page, town }) => {
  const booking = await town.book("harbor", { service: "Haircut" });
  await page.goto(booking.page);
  await page.getByRole("link", { name: "Change time" }).click();
  await expect(page.getByRole("heading", { name: "Change your appointment" })).toBeVisible();

  const move = page.getByRole("button", { name: "Move appointment" });
  await expect(move).toBeDisabled();
  const time = page.locator("fieldset label").last();
  await time.click();
  const chosen = await time.innerText();

  // Nobody can tell whether the first try got there. Asking twice does no harm.
  await loseAnswer(page);
  await move.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "can't tell whether that went through"
  );
  await move.click();

  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Your appointment has moved");
  await expect(heading).toBeFocused();
  await expect(page.getByText(chosen, { exact: true })).toBeVisible();

  // The page they came from knows about it too.
  await page.goBack();
  await expect(heading).toHaveText("You're booked");
  await expect(page.getByText(chosen, { exact: true })).toBeVisible();
});

test("the appointment can be added to any calendar", async ({ page, town }) => {
  const booking = await town.book("harbor", { service: "Haircut" });
  await page.goto(booking.page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Add to calendar" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("appointment.ics");
  const file = await readFile(await download.path(), "utf8");
  expect(file).toContain(`DTSTART:${booking.startsAt.replace(/[-:]|\.000/g, "")}`);
  expect(file).toContain("SUMMARY:Haircut at Harbor & Vine");
  // It may be shared, and the link would let anybody cancel.
  expect(file).not.toContain(booking.page.split("/").at(-1));
});
