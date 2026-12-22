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

test("a salon that can't be read at all can be read again", async ({ page, town }) => {
  await town.signIn(page, "lumen");
  await town.trouble(page, [{ path: "/rest/v1/profiles", fail: true }]);
  await page.goto("/dashboard");
  const problem = page.getByRole("main").getByRole("alert");
  await expect(problem).toContainText("Couldn't load this page", { timeout: 15_000 });

  await town.trouble(page, []);
  await problem.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(problem).toHaveCount(0);
});

/** Loading, failed, empty and there: four things that must never look like each other. */
test("appointments that can't be read say so, and can be read again", async ({ page, town }) => {
  await town.signIn(page, "lumen");
  const list = page.getByRole("main");
  const appointment = list.getByRole("button", { name: /Lash Fill|Clarifying Facial/ }).first();
  const empty = list.getByText(/Nothing coming up|No appointments/);

  await town.trouble(page, [{ path: "/rest/v1/appointments", delayMs: 1500 }]);
  await page.getByRole("link", { name: "Appointments" }).click();
  await expect(list.getByRole("status")).toHaveText("Loading…");
  await expect(empty).toHaveCount(0);
  await expect(appointment).toBeVisible();

  await town.trouble(page, [{ path: "/rest/v1/appointments", fail: true }]);
  await page.goto("/appointments");
  const problem = list.getByRole("alert");
  // The database client asks again for seven seconds before it gives up.
  await expect(problem).toContainText("Couldn't load appointments", { timeout: 15_000 });
  await expect(empty).toHaveCount(0);
  // Nothing about the inside of the system.
  await expect(page.getByText(/unreachable|PGRST|503/i)).toHaveCount(0);

  await town.trouble(page, []);
  const retry = problem.getByRole("button", { name: "Try again" });
  await retry.focus();
  await page.keyboard.press("Enter");
  await expect(appointment).toBeVisible();
  await expect(problem).toHaveCount(0);
  // The button has gone, so the next Tab has to start where it was.
  await page.keyboard.press("Tab");
  await expect(list.getByRole("button", { name: "New appointment" })).toBeFocused();

  await page.goto("/appointments?q=nobody-by-this-name");
  await expect(list.getByText("No appointments match")).toBeVisible();
  await expect(problem).toHaveCount(0);
});
