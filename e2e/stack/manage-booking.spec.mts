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
