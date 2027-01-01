import type { SupabaseClient } from "@supabase/supabase-js";

import { formatTimeRange } from "../../src/lib/format";
import { expect, test, type Town } from "./support.mjs";

/**
 * An appointment that changes while the salon has it open: whatever they do
 * next was decided about something that isn't so any more.
 */

const HOUR = 3_600_000;
const NEW_YORK = "America/New_York";

type Visit = { id: string; staff_id: string; starts_at: string; ends_at: string; status: string };

/** Books online, and answers with the salon's own record of it. */
async function visitBy(
  town: Town,
  owner: SupabaseClient,
  key: "harbor" | "northside",
  booking: { service: string; name: string; daysAhead: number }
): Promise<{ page: string; visit: Visit }> {
  const { page } = await town.book(key, booking);
  return { page, visit: await recordOf(owner, booking.name) };
}

async function recordOf(owner: SupabaseClient, name: string): Promise<Visit> {
  const { data, error } = await owner
    .from("appointments")
    .select("id, staff_id, starts_at, ends_at, status")
    .eq("contact_name", name)
    .single();
  expect(error).toBeNull();
  return data as Visit;
}

/** Somebody else at the salon, on another computer. */
async function meanwhile(owner: SupabaseClient, id: string, change: Record<string, unknown>) {
  const { error } = await owner.from("appointments").update(change).eq("id", id);
  expect(error).toBeNull();
}

type Times = Pick<Visit, "starts_at" | "ends_at">;
const later = ({ starts_at, ends_at }: Times, hours: number): Times => ({
  starts_at: new Date(Date.parse(starts_at) + hours * HOUR).toISOString(),
  ends_at: new Date(Date.parse(ends_at) + hours * HOUR).toISOString(),
});
/** As the panel writes it. */
const times = ({ starts_at, ends_at }: Times) => formatTimeRange(starts_at, ends_at, NEW_YORK);

const PEOPLE = ["Wanda Withdrawn", "Mona Moves", "Fay Early", "Sol Later"];
test.afterEach(async ({ town }) => {
  for (const key of ["harbor", "northside"] as const) {
    const { error } = await (await town.owner(key)).from("customers").delete().in("name", PEOPLE);
    expect(error).toBeNull();
  }
});

test("a request withdrawn a moment ago can't be confirmed back into the diary", async ({
  page,
  town,
}) => {
  const owner = await town.owner("northside");
  const booking = await visitBy(town, owner, "northside", {
    service: "Fade",
    name: "Wanda Withdrawn",
    daysAhead: 6,
  });
  await town.signIn(page, "northside");
  const confirm = page.getByRole("button", { name: "Confirm Wanda Withdrawn" });
  await expect(confirm).toBeVisible();

  const token = booking.page.split("/").at(-1);
  const { error } = await town.stranger().rpc("cancel_booking", { p_token: token });
  expect(error).toBeNull();
  await confirm.click();

  await expect(
    page.getByText("Wanda Withdrawn's request has changed in the meantime")
  ).toBeVisible();
  await expect(confirm).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /to answer|is answered/ })).toBeFocused();
  expect((await recordOf(owner, "Wanda Withdrawn")).status).toBe("cancelled");
});

test("a visit that has just moved isn't called off or moved by mistake", async ({ page, town }) => {
  const owner = await town.owner("harbor");
  const { visit } = await visitBy(town, owner, "harbor", {
    service: "Haircut",
    name: "Mona Moves",
    daysAhead: 9,
  });
  await town.signIn(page, "harbor");
  await page.goto(`/calendar?appointment=${visit.id}`);
  const panel = page.getByRole("dialog", { name: /Mona Moves/ });
  await expect(panel.getByText(times(visit))).toBeVisible();

  // To the evening, when nobody else can be in the way.
  const evening = later(visit, 10);
  await meanwhile(owner, visit.id, evening);
  await panel.getByRole("button", { name: "Cancel appointment" }).click();
  const sure = page.getByRole("dialog", { name: "Cancel Mona Moves's appointment?" });
  await sure.getByRole("button", { name: "Cancel appointment" }).click();
  await expect(sure).toHaveCount(0);
  await expect(panel.getByRole("alert")).toContainText("This appointment has changed");
  await expect(panel.getByText(times(evening))).toBeVisible();
  expect((await recordOf(owner, "Mona Moves")).status).toBe("confirmed");

  // The same while the form to move it is open.
  await panel.getByRole("button", { name: "Move" }).click();
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await panel.getByLabel("Time", { exact: true }).fill("06:15");
  const night = later(visit, 11);
  await meanwhile(owner, visit.id, night);
  await panel.getByRole("button", { name: "Move appointment" }).click();
  await expect(panel.getByRole("alert")).toContainText("This appointment has changed");
  await expect(panel.getByText(times(night))).toBeVisible();
  expect(Date.parse((await recordOf(owner, "Mona Moves")).starts_at)).toBe(
    Date.parse(night.starts_at)
  );
});

test("a time given to somebody else can be shared, if the salon says so", async ({ page, town }) => {
  const owner = await town.owner("harbor");
  const { visit } = await visitBy(town, owner, "harbor", {
    service: "Haircut",
    name: "Fay Early",
    daysAhead: 9,
  });
  await meanwhile(owner, visit.id, { status: "cancelled" });
  const { data: haircut } = await owner
    .from("services")
    .select("id, business_id")
    .eq("name", "Haircut")
    .single();
  const { business_id, id: service_id } = haircut!;
  const { data: sol } = await owner
    .from("customers")
    .insert({ business_id, name: "Sol Later" })
    .select("id")
    .single();
  const { staff_id, starts_at, ends_at } = visit;
  const { error } = await owner.from("appointments").insert({
    business_id,
    customer_id: sol!.id,
    service_id,
    staff_id,
    starts_at,
    ends_at,
    status: "confirmed",
  });
  expect(error).toBeNull();

  await town.signIn(page, "harbor");
  await page.goto(`/calendar?appointment=${visit.id}`);
  const panel = page.getByRole("dialog", { name: /Fay Early/ });
  await panel.getByRole("button", { name: "Put back to confirmed" }).click();
  await expect(panel.getByRole("alert")).toContainText(/already has Sol Later, .*room for both/);
  expect((await recordOf(owner, "Fay Early")).status).toBe("cancelled");

  await panel.getByRole("button", { name: "Put back anyway" }).click();
  await expect(panel.locator(":focus")).toHaveText("Confirmed");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  expect((await recordOf(owner, "Fay Early")).status).toBe("confirmed");
});
