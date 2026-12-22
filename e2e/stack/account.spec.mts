import { readFile } from "node:fs/promises";

import type { Page } from "@playwright/test";

import { expect, test } from "./support.mjs";

/** An owner taking their records with them. */

const files = (page: Page) => page.getByRole("region", { name: "Your records" });

test("an owner can take a copy of their records", async ({ page, town }) => {
  await town.signIn(page, "harbor");
  await page.goto("/settings");

  const saving = page.waitForEvent("download");
  await files(page).getByRole("button", { name: "Download customers" }).click();
  const saved = await saving;
  expect(saved.suggestedFilename()).toMatch(/^harbor-vine-salon-customers-\d{4}-\d\d-\d\d\.csv$/);

  const { count } = await (await town.owner("harbor"))
    .from("customers")
    .select("*", { count: "exact", head: true });
  const lines = (await readFile(await saved.path(), "utf8")).trimEnd().split("\r\n");
  expect(lines).toHaveLength(count! + 1);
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
    await town.trouble([{ as: "harbor", path: "/rest/v1/customer_stats", fail: true }]);
    try {
      await files(page).getByRole("button", { name: "Download everything" }).click();
      await expect(files(page).getByText("Preparing…")).toBeVisible();
      // The database client asks again for seven seconds before it gives up.
      await expect(files(page).getByRole("alert")).toBeVisible({ timeout: 15_000 });
      expect(saved).toEqual([]);
    } finally {
      await town.trouble([]);
    }
  });

  test("when they have been signed out", async ({ page, context }) => {
    // The answer is the sign-in page, which mustn't be saved as their customers.
    await context.clearCookies();
    await files(page).getByRole("button", { name: "Download customers" }).click();
    await expect(files(page).getByRole("alert")).toBeVisible();
    expect(saved).toEqual([]);
  });
});
