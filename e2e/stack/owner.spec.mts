import { figure } from "../figure.mjs";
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

test("a note half written is still there after looking something up", async ({ page, town }) => {
  const owner = await town.owner("harbor");
  const names = ["Nora Notes", "Olive Other"];
  try {
    for (const name of names) await town.book("harbor", { service: "Haircut", name, daysAhead: 9 });
    await town.signIn(page, "harbor");
    await page.goto("/calendar");
    const panel = page.getByRole("dialog");
    const note = panel.getByLabel("Your note");
    const look = async (name: string) => {
      const { data, error } = await owner
        .from("appointments")
        .select("id")
        .eq("contact_name", name)
        .single();
      expect(error).toBeNull();
      // Going there without leaving the page, as the links on it do.
      await page.evaluate((id) => history.pushState(null, "", `?appointment=${id}`), data!.id);
      await expect(panel.getByRole("heading", { name })).toBeVisible();
    };

    await look("Nora Notes");
    await note.fill("Allergic to ammonia, ask about");
    // Changing one's mind about moving it, and closing the panel by accident.
    await panel.getByRole("button", { name: "Move", exact: true }).click();
    await panel.getByRole("button", { name: "Keep as it is" }).click();
    await expect(note).toHaveValue("Allergic to ammonia, ask about");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await look("Olive Other");
    await expect(note).toHaveValue("");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await look("Nora Notes");
    await expect(note).toHaveValue("Allergic to ammonia, ask about");

    await note.fill("Allergic to ammonia.");
    const save = panel.getByRole("button", { name: "Save note" });
    await save.press("Enter");
    await expect(page.getByText("Saved your note")).toBeVisible();
    await expect(save).toHaveCount(0);
    await expect(note).toBeFocused();
    await page.reload();
    await expect(note).toHaveValue("Allergic to ammonia.");
  } finally {
    const { error } = await owner.from("customers").delete().in("name", names);
    expect(error).toBeNull();
  }
});

test("nobody can be booked with somebody who has left", async ({ page, town }) => {
  const owner = await town.owner("harbor");
  const { data } = await owner
    .from("appointments")
    .select("id, staff:staff(id, name)")
    .eq("status", "confirmed")
    .gt("starts_at", new Date().toISOString())
    .order("starts_at", { ascending: false })
    .limit(1)
    .single();
  const { id, staff } = data as unknown as { id: string; staff: { id: string; name: string } };
  const works = (is_active: boolean) => owner.from("staff").update({ is_active }).eq("id", staff.id);
  await town.signIn(page, "harbor");
  expect((await works(false)).error).toBeNull();
  try {
    await page.goto(`/calendar?appointment=${id}`);
    const panel = page.getByRole("dialog");
    // Theirs are still there, to be moved to somebody else.
    await panel.getByRole("button", { name: "Move", exact: true }).click();
    await expect(panel.getByRole("combobox", { name: "With" })).toContainText(staff.name);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);

    const heading = page.getByRole("heading", { level: 2, name: staff.name });
    await expect(heading.locator("..")).toContainText("No longer works here");
    const { x, width } = (await heading.boundingBox())!;
    const grid = (await page.getByRole("region", { name: /by staff member/ }).boundingBox())!;
    await page.mouse.click(x + width / 2, grid.y + grid.height - 40);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } finally {
    expect((await works(true)).error).toBeNull();
  }
});

test("visits nobody marked are missing from the reports, which say so", async ({ page, town }) => {
  const owner = await town.owner("harbor");
  const name = "Una Marked";
  const [{ data: profile }, { data: person }, { data: service }] = await Promise.all([
    owner.from("profiles").select("business_id").single(),
    owner.from("staff").select("id").eq("name", "Imani Clarke").single(),
    owner.from("services").select("id").eq("name", "Brow Shape").single(),
  ]);
  const business_id = profile!.business_id;
  await town.signIn(page, "harbor");
  const notice = page.getByText(/in this period (isn't|aren't) marked/);
  const unmarked = async () => {
    await page.goto("/reports?days=7");
    await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
    return (await notice.count()) && Number((await notice.innerText()).split(" ")[0]);
  };
  const before = await unmarked();
  const visits = await figure(page, "Visits");
  try {
    const { data: customer, error } = await owner
      .from("customers")
      .insert({ business_id, name })
      .select("id")
      .single();
    expect(error).toBeNull();
    // Long before opening, three days ago, where nobody can be in the way.
    const starts = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    starts.setUTCHours(9, 0, 0, 0);
    const visit = await owner.from("appointments").insert({
      business_id,
      customer_id: customer!.id,
      staff_id: person!.id,
      service_id: service!.id,
      starts_at: starts.toISOString(),
      ends_at: new Date(starts.getTime() + 30 * 60 * 1000).toISOString(),
      status: "confirmed",
    });
    expect(visit.error).toBeNull();

    expect(await unmarked()).toBe(before + 1);
    expect(await figure(page, "Visits")).toBe(visits);
    await page.getByRole("link", { name: /^Mark (it|them)$/ }).click();
    await expect(page.getByRole("combobox", { name: /status/i })).toContainText("Not marked yet");
    await page.getByRole("textbox", { name: /search/i }).fill(name);
    await page.getByRole("button", { name: new RegExp(name) }).click();
    const panel = page.getByRole("dialog");
    await panel.getByRole("button", { name: "Mark completed" }).click();
    await expect(panel.getByText("Completed", { exact: true })).toBeVisible();

    expect(await unmarked()).toBe(before);
    expect(await figure(page, "Visits")).toBe(visits + 1);
  } finally {
    expect((await owner.from("customers").delete().eq("name", name)).error).toBeNull();
  }
});

test("somebody who has left still does what they did once a service is edited", async ({
  page,
  town,
}) => {
  const owner = await town.owner("harbor");
  const { data: profile } = await owner.from("profiles").select("business_id").single();
  const business_id = profile!.business_id;
  const [staff, service] = await Promise.all([
    owner
      .from("staff")
      .insert([
        { business_id, name: "Gone Girard", role: "stylist", is_active: false },
        { business_id, name: "Still Stevens", role: "stylist", is_active: true },
      ])
      .select("id, name"),
    owner
      .from("services")
      .insert({
        business_id,
        name: "Gloss Test",
        category: "hair",
        duration_min: 30,
        price_cents: 3000,
        online_booking: false,
      })
      .select("id")
      .single(),
  ]);
  try {
    expect([staff.error, service.error]).toEqual([null, null]);
    const id = service.data!.id;
    const performs = async () => {
      const { data } = await owner.from("staff_services").select("staff_id").eq("service_id", id);
      return staff.data!.filter((one) => data!.some(({ staff_id }) => staff_id === one.id));
    };
    for (const { id: target_staff_id } of staff.data!) {
      const { error } = await owner.rpc("set_staff_services", { target_staff_id, service_ids: [id] });
      expect(error).toBeNull();
    }

    await town.signIn(page, "harbor");
    await page.goto("/services");
    const row = page.getByRole("listitem").filter({ hasText: "Gloss Test" });
    await expect(row).toContainText("Still Stevens");
    await expect(row).not.toContainText("Gone Girard");
    await row.getByRole("button", { name: "Actions for Gloss Test" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const form = page.getByRole("dialog");
    // Everybody who can be ticked, and then nobody who can.
    await form.getByRole("button", { name: "Select all" }).click();
    await form.getByRole("button", { name: "Clear all" }).click();
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form).toHaveCount(0);
    await expect(row).toContainText("Nobody performs it yet, so customers can't book it");
    expect((await performs()).map((one) => one.name)).toEqual(["Gone Girard"]);
  } finally {
    const gone = await Promise.all([
      owner.from("services").delete().eq("name", "Gloss Test"),
      owner.from("staff").delete().in("name", ["Gone Girard", "Still Stevens"]),
    ]);
    expect(gone.map(({ error }) => error)).toEqual([null, null]);
  }
});

test("deleting a customer says which visits go with them", async ({ page, town }) => {
  const owner = await town.owner("harbor");
  const name = "Della Gone";
  await town.book("harbor", { service: "Brow Shape", name, daysAhead: 11 });
  const { data } = await owner.from("customers").select("id").eq("name", name).single();
  const { id } = data!;
  try {
    await town.signIn(page, "harbor");
    await page.goto(`/customers/${id}`);
    await page.getByRole("button", { name: "Delete" }).click();
    const question = page.getByRole("dialog");
    await expect(question).toContainText("The visit they still have coming up goes too");
    await question.getByRole("button", { name: /^Delete/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Customers" })).toBeVisible();
    const left = await owner.from("appointments").select("id").eq("customer_id", id);
    expect([left.error, left.data]).toEqual([null, []]);
  } finally {
    expect((await owner.from("customers").delete().eq("id", id)).error).toBeNull();
  }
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
