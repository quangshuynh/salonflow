import { expect, test } from "./support.mjs";

/** The owner's side, when things go wrong. */

test("another salon's customer doesn't exist here", async ({ page, town }) => {
  const other = await town.owner("northside");
  const { data } = await other.from("customers").select("id, name").limit(1).single();

  await town.signIn(page, "harbor");
  await page.goto(`/customers/${data!.id}`);
  await expect(page.getByRole("heading", { name: /not found|doesn't exist/i })).toBeVisible();
  await expect(page.getByText(data!.name)).toHaveCount(0);
});

test("a booking that can't be saved keeps everything that was typed", async ({ page, town }) => {
  await town.signIn(page, "harbor");
  await page.goto("/appointments");
  await page.getByRole("button", { name: "New appointment" }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("combobox", { name: "Customer" }).fill("Percy");
  await page.getByRole("option", { name: /Percy O'Neill/ }).click();
  await form.getByRole("combobox", { name: "Service" }).click();
  await page.getByRole("option", { name: /Haircut/ }).click();
  await form.getByRole("combobox", { name: /Staff|With/ }).click();
  await page.getByRole("option", { name: "Renata Cruz" }).click();
  await form.getByLabel(/Note/).fill("Prefers the window chair.");
  await form.getByRole("button", { pressed: false }).filter({ hasText: /[AP]M$/ }).last().click();

  await page.route("**/appointments", (route) => route.abort("internetdisconnected"), {
    times: 1,
  });
  const book = form.getByRole("button", { name: /^Book/ });
  await book.click();

  const problem = form.getByRole("alert");
  await expect(problem).toBeVisible();
  await expect(form.getByLabel(/Note/)).toHaveValue("Prefers the window chair.");
  await expect(form.getByRole("combobox", { name: "Customer" })).toHaveValue(/Percy O'Neill/);

  await book.click();
  await expect(page.getByRole("dialog", { name: /New appointment/ })).toHaveCount(0);
});

test("appointments that can't be read say so, and can be read again", async ({ page, town }) => {
  await town.signIn(page, "lumen");
  await town.trouble([{ as: "lumen", path: "/rest/v1/appointments", fail: true }]);
  try {
    await page.goto("/appointments");
    const problem = page.getByRole("alert").filter({ hasText: /load/i });
    await expect(problem).toBeVisible();
    // Nothing about the inside of the system, and nothing that looks empty.
    await expect(page.getByText(/unreachable|PGRST|503/i)).toHaveCount(0);
    await expect(page.getByText(/No appointments|Nothing booked/)).toHaveCount(0);

    await town.trouble([]);
    await problem.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("button", { name: /Lash Fill|Clarifying Facial/ }).first()).toBeVisible();
  } finally {
    await town.trouble([]);
  }
});
