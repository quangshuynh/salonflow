import { expect, test, type Page } from "@playwright/test";

/** The owner's side, where a hasty hand or a keyboard could go wrong. */

/** The booking form, with somebody to book for and a service, but nobody to do it yet. */
async function startBooking(page: Page) {
  await page.getByRole("button", { name: "New appointment" }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("combobox", { name: "Customer" }).fill("willa");
  await page.getByRole("option", { name: /Willa Vance/ }).click();
  await form.getByRole("combobox", { name: "Service" }).click();
  await page.getByRole("option", { name: /Gel Manicure/ }).click();
  const times = form.getByRole("group", { name: /^Free on/ }).getByRole("button");
  await expect(times.first()).toBeVisible();
  return { form, times };
}

test("what is being typed stays there when results for the first letters arrive", async ({ page }) => {
  await page.goto("/customers");
  const search = page.getByRole("textbox", { name: /search/i });
  await page.route(/customers\?q=wil&/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fallback();
  });
  const looking = page.waitForRequest(/customers\?q=wil&/);
  await search.pressSequentially("wil");
  await looking;
  // Never long enough a pause to be taken for the end of it.
  await search.pressSequentially("la vance", { delay: 90 });
  await expect(page).toHaveURL(/q=willa/);
  await expect(search).toHaveValue("willa vance");
  await expect(page.getByRole("main").getByRole("row")).toHaveCount(2);

  // Going back changes the address some other way, and the box follows.
  await page.goBack();
  await expect(search).not.toHaveValue("willa vance");
  await expect(search).toHaveValue(new URL(page.url()).searchParams.get("q") ?? "");
});

test("a search copied with spaces around it finds the same", async ({ page }) => {
  await page.goto("/customers?q=%20willa%20vance%20");
  await expect(page.getByRole("textbox", { name: /search/i })).toHaveValue("willa vance");
  await expect(page.getByRole("main").getByRole("row")).toHaveCount(2);
});

test("a free time can be picked from the keyboard, and picks somebody too", async ({ page }) => {
  await page.goto("/appointments");
  const { form, times } = await startBooking(page);
  const time = times.nth(3);
  const name = await time.innerText();
  await time.press("Enter");
  await expect(form.getByRole("combobox", { name: "With" })).not.toContainText("Select");
  await expect(form.getByRole("status")).toHaveCount(0);
  await expect(form.getByRole("button", { name, pressed: true })).toBeFocused();
});

test("what was just booked can be opened from another page", async ({ page }) => {
  await page.goto("/appointments");
  const { form, times } = await startBooking(page);
  await times.first().click();
  await form.getByRole("button", { name: /^Book/ }).click();
  await expect(page.getByText("Booked Willa Vance")).toBeVisible();

  await page.getByRole("link", { name: "Customers" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Customers" })).toBeVisible();
  await page.getByRole("button", { name: "View", exact: true }).click();
  const link = page.getByRole("dialog").getByRole("link", { name: "Willa Vance" });
  await expect(link).toBeVisible();

  // Following a link out of the panel leaves it behind, also on the way back.
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: "Willa Vance" })).toBeVisible();
  await expect(link).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Customers" })).toBeVisible();
  await expect(link).toHaveCount(0);
});

test("a long table of takings can be read from the keyboard", async ({ page }) => {
  await page.goto("/reports");
  await page.getByText("Show as a table").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  const table = page.getByRole("region", { name: /as a table/ });
  await expect(table).toBeFocused();
  await page.keyboard.press("End");
  await expect.poll(() => table.evaluate(({ scrollTop }) => scrollTop)).toBeGreaterThan(0);
});
