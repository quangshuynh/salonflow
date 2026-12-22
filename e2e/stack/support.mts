import { randomBytes } from "node:crypto";

import { test as base, expect, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";

import { connect, findSalons, signInAs } from "../../scripts/lib/local-stack.mjs";
import { addDays, todayIn, weekdayOf, zonedToInstant } from "../../src/lib/time";

type SalonKey = "harbor" | "northside" | "lumen";
export type Salon = {
  key: SalonKey;
  name: string;
  email: string;
  password: string;
  bookingPage: string;
};

/** The three made-up salons, and ways to be somebody at one of them. */
export class Town {
  constructor(
    private stack: { url: string; key: string },
    private salons: Salon[]
  ) {}

  salon(key: SalonKey): Salon {
    const salon = this.salons.find((item) => item.key === key);
    if (!salon) throw new Error(`There is no salon called ${key}`);
    return salon;
  }

  /** Somebody without an account, talking to the database directly. */
  stranger(): SupabaseClient {
    return connect(this.stack);
  }

  /** A salon's owner, talking to the database directly. */
  owner(key: SalonKey): Promise<SupabaseClient> {
    return signInAs(this.stack, this.salon(key));
  }

  /** Signs in as a salon's owner in the browser. */
  async signIn(page: Page, key: SalonKey) {
    const { email, password } = this.salon(key);
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard");
  }

  /**
   * Makes requests to the database slow or fail for one salon's owner, and
   * nobody else, until called again. See scripts/lib/unreliable-api.mjs.
   */
  async trouble(items: { as: SalonKey; path: string; delayMs?: number; fail?: boolean }[]) {
    const body = items.map(({ as, ...item }) => ({ ...item, email: this.salon(as).email }));
    await fetch("http://127.0.0.1:3121/__trouble", { method: "PUT", body: JSON.stringify(body) });
  }

  /** What the public page shows of a salon, and of one of its services. */
  async menu(key: SalonKey, service: string) {
    const slug = this.salon(key).bookingPage.replace("/book/", "");
    const { data } = await this.stranger().rpc("get_booking_page", { p_slug: slug });
    const offered = data.services.find((item: { name: string }) => item.name === service);
    return { slug, timeZone: data.timezone as string, offered };
  }

  /** Books one exact time, as somebody quicker than whoever is looking at it. */
  async take(key: SalonKey, { service, startsAt }: { service: string; startsAt: string }) {
    const { slug, offered } = await this.menu(key, service);
    const { error } = await this.stranger().rpc("create_booking", {
      p_slug: slug,
      p_service_id: offered.id,
      p_staff_id: null,
      p_starts_at: startsAt,
      p_name: "Quicker Than You",
      p_email: "quicker@example.com",
      p_phone: "(555) 010-9001",
      p_note: "",
      p_price_cents: offered.price_cents,
      p_token: randomBytes(32).toString("base64url"),
    });
    if (error) throw new Error(error.message);
  }

  /**
   * Books the way the website does, at the first time that is free from ten
   * in the morning on, and answers with the booking's own page.
   */
  async book(
    key: SalonKey,
    { service, name = "Priya Raman", daysAhead = 3 }: { service: string; name?: string; daysAhead?: number }
  ): Promise<{ page: string; startsAt: string }> {
    const slug = this.salon(key).bookingPage.replace("/book/", "");
    const visitor = this.stranger();
    const { data } = await visitor.rpc("get_booking_page", { p_slug: slug });
    const offered = data.services.find((item: { name: string }) => item.name === service);
    const { timezone } = data;
    const token = randomBytes(32).toString("base64url");

    for (let day = daysAhead; day < daysAhead + 21; day += 1) {
      const date = addDays(todayIn(timezone, Date.now()), day);
      if (weekdayOf(date) === 0) continue;
      for (let minutes = 600; minutes < 1020; minutes += 15) {
        const startsAt = new Date(zonedToInstant(date, minutes, timezone)).toISOString();
        const { error } = await visitor.rpc("create_booking", {
          p_slug: slug,
          p_service_id: offered.id,
          p_staff_id: null,
          p_starts_at: startsAt,
          p_name: name,
          p_email: `${token.slice(0, 12).toLowerCase()}@example.com`,
          p_phone: "(555) 010-9000",
          p_note: "",
          p_price_cents: offered.price_cents,
          p_token: token,
        });
        if (!error) return { page: `/booking/${token}`, startsAt };
        if (error.message !== "slot_unavailable") throw new Error(error.message);
      }
    }
    throw new Error(`Nothing was free at ${slug}`);
  }
}

/**
 * The address of the time step with a free time already chosen: the first
 * that the salon's page offers on or after a day so many days ahead.
 */
export async function bookable(
  town: Town,
  key: SalonKey,
  { service, daysAhead }: { service: string; daysAhead: number }
): Promise<{ url: string; service: string; startsAt: string }> {
  const { slug, timeZone, offered } = await town.menu(key, service);
  const from = addDays(todayIn(timeZone, Date.now()), daysAhead);
  const query = new URLSearchParams({ service: offered.id, from });
  const answer = await fetch(`http://localhost:3120/book/${slug}/availability?${query}`);
  const { days } = (await answer.json()) as { days: { times: string[] }[] };
  const [startsAt] = days.flatMap(({ times }) => times);
  if (!startsAt) throw new Error(`Nothing is free at ${slug} for ${service}`);
  const step = new URLSearchParams({ service: offered.id, staff: "any", at: startsAt, step: "time" });
  return { url: `/book/${slug}?${step}`, service: offered.id, startsAt };
}

export const test = base.extend<object, { town: Town }>({
  town: [
    async ({}, use) => {
      const found = await findSalons();
      if (!found) throw new Error("The made-up salons can't be reached. Start them: npm run stack");
      await use(new Town(found.stack, found.salons as Salon[]));
    },
    { scope: "worker" },
  ],
});

export { expect };
