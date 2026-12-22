import { expect, test, type Locator, type Page } from "@playwright/test";

/** Gets somewhere the way somebody without a mouse does. */
async function tabTo(page: Page, target: Locator, most = 40) {
  for (let presses = 0; presses < most; presses += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Not reached in ${most} presses of Tab: ${target}`);
}

test("an appointment can be booked, moved and cancelled without a mouse", async ({ page }) => {
  await page.goto("/book/glow-and-co");
  await tabTo(page, page.getByRole("link", { name: /Gel Manicure/ }));
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: /Who would you like to see/ })).toBeFocused();
  await tabTo(page, page.getByRole("button", { name: /Anyone available/ }));
  await page.keyboard.press("Enter");

  // The day is one stop and the times another; arrows move within each.
  await expect(page.getByRole("heading", { name: /When suits you/ })).toBeFocused();
  await tabTo(page, page.getByRole("radio", { name: /, today/ }));
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("group", { name: "Thursday, June 18" })).toBeVisible();
  const times = page.getByRole("group", { name: "Thursday, June 18" }).getByRole("radio");
  await tabTo(page, times.first());
  await page.keyboard.press("Space");
  await expect(times.first()).toBeChecked();
  await tabTo(page, page.getByRole("button", { name: "Continue" }));
  await page.keyboard.press("Enter");

  // A mistake is pointed out where it is, and the rest stays filled in.
  await expect(page.getByRole("heading", { name: /Your details/ })).toBeFocused();
  await tabTo(page, page.getByLabel("Name"));
  await page.keyboard.type("Sam Okafor");
  await page.keyboard.press("Tab");
  await page.keyboard.type("sam.okafor");
  await page.keyboard.press("Tab");
  await page.keyboard.type("(555) 010-4413");
  await page.keyboard.press("Enter");
  const email = page.getByLabel("Email");
  await expect(email).toBeFocused();
  await expect(email).toHaveAccessibleDescription(/name@example\.com/);
  await expect(page.getByLabel("Name")).toHaveValue("Sam Okafor");
  await page.keyboard.press("End");
  await page.keyboard.type("@example.com");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: /Check your appointment/ })).toBeFocused();
  await tabTo(page, page.getByRole("button", { name: "Request appointment" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Request sent" })).toBeFocused();

  await tabTo(page, page.getByRole("link", { name: "Change time" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Change your appointment" })).toBeVisible();
  await tabTo(page, page.getByRole("radio", { name: /M$/ }).first());
  await page.keyboard.press("Space");
  await expect(page.getByText("That's the time you have now.")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await tabTo(page, page.getByRole("button", { name: "Move appointment" }));
  await page.keyboard.press("Enter");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(page.getByText(/still has to confirm the new time/)).toBeVisible();
  await expect(heading).toBeFocused();

  await tabTo(page, page.getByRole("button", { name: /^(Cancel appointment|Withdraw)/ }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(heading).toHaveText("This appointment is cancelled");
  await expect(heading).toBeFocused();
});

test("a form opens with its first field ready to type in", async ({ page }) => {
  await page.goto("/appointments");
  await page.getByRole("button", { name: "New appointment" }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByRole("combobox", { name: "Customer" })).toBeFocused();
  await page.keyboard.type("willa");
  await page.getByRole("option", { name: /Willa Vance/ }).click();
  await expect(form.getByRole("combobox", { name: "Customer" })).toHaveValue("Willa Vance");
});
