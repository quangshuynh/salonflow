import { readFile } from "node:fs/promises";

import type { Page } from "@playwright/test";

import { expect, test } from "./support.mjs";

/** An owner taking their records with them, and closing their salon. */

const files = (page: Page) => page.getByRole("region", { name: "Your records" });

test("an owner can take a copy of their records", async ({ page, town }) => {
  await town.signIn(page, "harbor");
  await page.goto("/settings");
  const owner = await town.owner("harbor");
  const customers = async () => {
    const { count } = await owner.from("customers").select("*", { count: "exact", head: true });
    return count!;
  };

  // Somebody may book for the first time while this runs, in the tests beside it.
  const before = await customers();
  const saving = page.waitForEvent("download");
  await files(page).getByRole("button", { name: "Download customers" }).click();
  const saved = await saving;
  expect(saved.suggestedFilename()).toMatch(/^harbor-vine-salon-customers-\d{4}-\d\d-\d\d\.csv$/);

  const after = await customers();
  const [, ...lines] = (await readFile(await saved.path(), "utf8")).trimEnd().split("\r\n");
  expect(lines.length).toBeGreaterThanOrEqual(before);
  expect(lines.length).toBeLessThanOrEqual(after);
  expect(lines.some((line) => line.startsWith("Percy O'Neill,"))).toBe(true);
});

test.describe("a copy that can't be made says so, and saves nothing", () => {
  let saved: string[];
  test.beforeEach(async ({ page, town }) => {
    saved = [];
    page.on("download", (download) => saved.push(download.suggestedFilename()));
    await town.signIn(page, "harbor");
    await page.goto("/settings");
  });

  test("when the database can't be reached", async ({ page, town }) => {
    await town.trouble(page, [{ path: "/rest/v1/customer_stats", fail: true }]);
    await files(page).getByRole("button", { name: "Download everything" }).click();
    await expect(files(page).getByText("Preparing…")).toBeVisible();
    // The database client asks again for seven seconds before it gives up.
    await expect(files(page).getByRole("alert")).toBeVisible({ timeout: 15_000 });
    expect(saved).toEqual([]);
  });

  test("when they have been signed out", async ({ page, context }) => {
    // The answer is the sign-in page, which mustn't be saved as their customers.
    await context.clearCookies();
    await files(page).getByRole("button", { name: "Download customers" }).click();
    await expect(files(page).getByRole("alert")).toBeVisible();
    expect(saved).toEqual([]);
  });
});

test("a salon can be closed, and kept after all", async ({ page, town }) => {
  // Lumen doesn't take bookings online, so keeping it puts it back exactly.
  await town.signIn(page, "lumen");
  await page.goto("/settings");
  const section = page.getByRole("region", { name: "Close your salon" });
  await section.getByRole("button", { name: "Close this salon" }).click();

  const dialog = page.getByRole("dialog", { name: "Close Lumen Skin & Lash?" });
  const confirm = dialog.getByRole("button", { name: "Close this salon" });
  await dialog.getByLabel("Type Lumen Skin & Lash to confirm").fill("Lumen");
  await confirm.click();
  await expect(dialog.getByRole("alert")).toContainText("isn't your salon's name");
  await expect(dialog.getByLabel("Type Lumen Skin & Lash to confirm")).toHaveValue("Lumen");

  await dialog.getByLabel("Type Lumen Skin & Lash to confirm").fill("lumen skin & lash");
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(section).toContainText("Your salon is closing.");
  // The button that opened the dialog has gone, but the place hasn't been lost.
  await expect(section.locator(":focus")).toHaveCount(1);

  const notice = page.getByText("This salon is closing.");
  try {
    await page.goto("/calendar");
    await expect(notice).toBeVisible();
    await page.getByRole("link", { name: "Keep it open" }).click();
    await section.getByRole("button", { name: "Keep my salon open" }).click();
    await expect(page.getByText("Your salon stays open")).toBeVisible();
    await expect(notice).toBeHidden();
    await expect(section.getByRole("button", { name: "Close this salon" })).toBeVisible();
    await expect(section.locator(":focus")).toHaveCount(1);
  } finally {
    await (await town.owner("lumen")).rpc("keep_account");
  }
});
