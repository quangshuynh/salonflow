import { expect, test } from "@playwright/test";

/** What browsers are told to refuse on our behalf, and that it isn't us. */

for (const path of ["/", "/dashboard", "/book/glow-and-co", "/nothing-here", "/settings/export/customers.csv"]) {
  test(`${path} can't be framed, or load and send things elsewhere`, async ({ request }) => {
    const headers = (await request.get(path)).headers();
    const policy = headers["content-security-policy"] ?? "";
    for (const rule of ["default-src 'self'", "form-action 'self'", "frame-ancestors 'none'"]) {
      expect(policy).toContain(rule);
    }
    expect(policy).not.toContain("unsafe-eval");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
}

test("nothing of our own is refused", async ({ page }) => {
  const refused: string[] = [];
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) refused.push(message.text());
  });
  for (const path of ["/", "/book/glow-and-co", "/dashboard", "/reports", "/settings"]) {
    await page.goto(path, { waitUntil: "networkidle" });
  }
  // The one thing that is a page within a page.
  await page.locator("iframe").scrollIntoViewIfNeeded();
  const email = page.frameLocator("iframe").getByRole("link", { name: /See or change/ });
  await expect(email).toHaveCSS("color", "rgb(255, 255, 255)");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download customers" }).click();
  expect(await (await download).failure()).toBeNull();
  expect(refused).toEqual([]);
});
