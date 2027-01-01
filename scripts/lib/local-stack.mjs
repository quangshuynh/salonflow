/**
 * The Supabase stack on this machine, and the made-up salons in it.
 *
 * The salons are created the way real ones are: their owners sign up, and
 * everything after that goes through the REST API under row-level security.
 * Nothing here uses the key that skips those rules; only local-mail.mjs does.
 */

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { createClient } from "@supabase/supabase-js";

import {
  addDays,
  MINUTE_MS,
  todayIn,
  weekdayOf,
  zonedToInstant,
} from "../../src/lib/time.ts";
import { FIRST_NAMES, LAST_NAMES } from "../../src/features/demo/names.ts";
import { root } from "./app.mjs";
import { LOCAL_SALONS } from "./local-salons.mjs";

/** The release this was tried with. Newer ones bring other image versions. */
const CLI = "supabase@2.117.0";

/** Where the salons are and who can sign in. Ignored by git; see supabase/.gitignore. */
const SALONS_FILE = join(root, "supabase", "local-salons.json");

const DAY_MS = 24 * 60 * MINUTE_MS;
const HISTORY_DAYS = 63;
const AHEAD_DAYS = 14;

export class StackError extends Error {}

/**
 * Runs the Supabase CLI. A shell finds npx on every platform; the arguments
 * are always our own, never input.
 */
export function supabaseCli(args, { capture = false } = {}) {
  const result = spawnSync(`npx --yes ${CLI} ${args}`, {
    cwd: root,
    encoding: "utf8",
    shell: true,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (result.error) throw result.error;
  return result;
}

/** Where the running stack is, or null when it isn't running. */
export function findStack() {
  const { status, stdout } = supabaseCli("status -o json", { capture: true });
  if (status !== 0) return null;
  const {
    API_URL: url,
    PUBLISHABLE_KEY: key,
    SECRET_KEY: secretKey,
    MAILPIT_URL: mailbox,
  } = JSON.parse(stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1));
  assertLocal(url);
  return { url, key, secretKey, mailbox };
}

/** What the app has to be started with to use the stack instead of demo data. */
export function appEnv({ url, key }) {
  return {
    NEXT_PUBLIC_DEMO_MODE: "false",
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
  };
}

/** Made-up salons belong on this machine and nowhere else. */
function assertLocal(url) {
  const { hostname } = new URL(url);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(hostname)) {
    throw new StackError(`${hostname} is not this machine. Nothing was written.`);
  }
}

export function connect({ url, key }) {
  assertLocal(url);
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Resolves once the stack answers, which takes a moment after a fresh start or a reset. */
async function untilReady(stack) {
  const client = connect(stack);
  const deadline = Date.now() + 60_000;
  for (;;) {
    const [{ error }, auth] = await Promise.all([
      client.rpc("get_booking_page", { p_slug: "anybody-there" }),
      fetch(`${stack.url}/auth/v1/health`, { headers: { apikey: stack.key } }).catch(() => null),
    ]);
    if (!error && auth?.ok) return;
    if (Date.now() > deadline) {
      throw new StackError(`The stack doesn't answer: ${error?.message ?? "no sign-in service"}`);
    }
    await wait(500);
  }
}

/** Signs in as a salon's owner. */
export async function signInAs(stack, { email, password }) {
  const client = connect(stack);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new StackError(`Could not sign in as ${email}: ${error.message}`);
  return client;
}

/**
 * The salons made earlier and the stack they are in, or null when they can't
 * be reached. Much quicker than asking the CLI, so tests start with this.
 */
export async function findSalons() {
  if (!existsSync(SALONS_FILE)) return null;
  const { stack, salons } = JSON.parse(readFileSync(SALONS_FILE, "utf8"));
  try {
    await signInAs(stack, salons[0]);
    return { stack, salons };
  } catch (error) {
    if (!(error instanceof StackError)) throw error;
    return null;
  }
}

export function forgetSalons() {
  rmSync(SALONS_FILE, { force: true });
}

export async function makeSalons({ url, key }, now = new Date()) {
  const stack = { url, key };
  await untilReady(stack);
  const salons = [];
  for (const salon of LOCAL_SALONS) salons.push(await makeSalon(stack, salon, now));
  writeFileSync(SALONS_FILE, `${JSON.stringify({ stack, salons }, null, 2)}\n`);
  return { salons, file: SALONS_FILE };
}

// ── One salon ────────────────────────────────────────────────────────────

async function makeSalon(stack, salon, now) {
  const { owner, business } = salon;
  const password = randomBytes(18).toString("base64url");
  const client = connect(stack);

  const signedUp = await client.auth.signUp({
    email: owner.email,
    password,
    options: { data: { full_name: owner.name } },
  });
  if (signedUp.error) {
    throw new StackError(
      `Could not sign up ${owner.email}: ${signedUp.error.message}. ` +
        "If the salons were made before, start over with: npm run stack:reset"
    );
  }

  const businessId = await must(
    client.rpc("create_business_with_owner", {
      business_name: business.name,
      owner_name: owner.name,
    })
  );
  // Everyone starts out taking bookings online; one of them has since paused.
  const { online_booking_enabled: stillOnline, ...details } = business;
  await must(
    client.from("businesses").update({ ...details, online_booking_enabled: true }).eq("id", businessId)
  );
  await must(client.rpc("replace_business_hours", { windows: salon.hours }));

  const today = todayIn(business.timezone, now);
  await insertAll(
    client,
    "business_closures",
    businessId,
    salon.closures.map(({ inDays, length, reason }) => ({
      starts_on: addDays(today, inDays),
      ends_on: addDays(today, inDays + length - 1),
      reason,
    }))
  );

  const services = await insertAll(client, "services", businessId, salon.services);
  const customers = await insertAll(
    client,
    "customers",
    businessId,
    [...salon.customers, ...regulars(salon)].map((customer, index, { length }) => ({
      ...customer,
      // Some were there before the diary starts, and some have come since.
      created_at: new Date(
        now.getTime() - (HISTORY_DAYS * 2 * DAY_MS * (length - index)) / length
      ).toISOString(),
    }))
  );
  const staff = await insertAll(
    client,
    "staff",
    businessId,
    salon.staff.map(({ name, role }) => ({
      name,
      role,
      // Reports count somebody's hours from the day they joined.
      created_at: new Date(now.getTime() - HISTORY_DAYS * 2 * DAY_MS).toISOString(),
    }))
  );

  const team = salon.staff.map((member) => ({
    ...member,
    id: staff.find(({ name }) => name === member.name).id,
    services: services.filter(({ name }) => member.performs.includes(name)),
  }));
  for (const { id, services: performed, hours, breaks, away } of team) {
    await must(
      client.rpc("set_staff_services", {
        target_staff_id: id,
        service_ids: performed.map((service) => service.id),
      })
    );
    if (hours || breaks) {
      await must(
        client.rpc("save_staff_schedule", {
          target_staff_id: id,
          use_business_hours: !hours,
          hours: hours ?? [],
          breaks: breaks ?? [],
        })
      );
    }
    if (away) {
      const midnight = (date) => new Date(zonedToInstant(date, 0, business.timezone)).toISOString();
      const first = addDays(today, away.inDays);
      await must(
        client.from("staff_time_off").insert({
          business_id: businessId,
          staff_id: id,
          starts_at: midnight(first),
          ends_at: midnight(addDays(first, away.length)),
          reason: away.reason,
        })
      );
    }
  }

  const diary = fillDiary({ salon, team, customers, today, now });
  await insertAll(client, "appointments", businessId, diary);
  const bookings = await bookOnline(stack, { salon, services, today });
  if (!stillOnline) {
    await must(
      client.from("businesses").update({ online_booking_enabled: false }).eq("id", businessId)
    );
  }

  return {
    key: salon.key,
    name: business.name,
    email: owner.email,
    password,
    bookingPage: `/book/${business.slug}`,
    bookings,
  };
}

async function must(request) {
  const { data, error } = await request;
  if (error) throw new StackError(`${error.code ?? ""} ${error.message}`.trim());
  return data;
}

function insertAll(client, table, businessId, rows) {
  return must(
    client
      .from(table)
      .insert(
        rows.map((row) => ({ ...row, business_id: businessId })),
        // A column only some rows name gets its default in the others.
        { defaultToNull: false }
      )
      .select()
  );
}

/** Enough other customers that nobody comes in every day. */
function regulars({ key, regulars: count }) {
  const random = randomFrom(`${key} customers`);
  const offset = Math.floor(random() * LAST_NAMES.length);
  return Array.from({ length: count }, (_, index) => {
    const first = FIRST_NAMES[index % FIRST_NAMES.length];
    // The lists have no factor in common, so no name comes up twice.
    const last = LAST_NAMES[(index + offset) % LAST_NAMES.length];
    return {
      name: `${first} ${last}`,
      email: `${first}.${last}@example.com`.toLowerCase(),
      phone: `(555) 01${1 + (index % 8)}-${String(Math.floor(random() * 10_000)).padStart(4, "0")}`,
    };
  });
}

/** Nine weeks behind the salon and two ahead: the same ones on every run. */
function fillDiary({ salon, team, customers, today, now }) {
  const random = randomFrom(salon.key);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const { timezone } = salon.business;
  const rows = [];
  const known = customers.map(({ id, created_at: since }) => ({ id, since: Date.parse(since) }));

  for (let offset = -HISTORY_DAYS; offset <= AHEAD_DAYS; offset += 1) {
    const date = addDays(today, offset);
    const isToday = ({ weekday }) => weekday === weekdayOf(date);

    for (const member of team) {
      const open = (member.hours ?? salon.hours).find(isToday);
      const { away } = member;
      const isAway = away && offset >= away.inDays && offset < away.inDays + away.length;
      if (!open || isAway) continue;
      const pause = member.breaks?.find(isToday);

      let clock = open.starts_min;
      while (clock < open.ends_min) {
        const service = pick(member.services);
        const { duration_min: length, buffer_after_min: after } = service;
        const meetsPause =
          pause && clock < pause.ends_min && clock + length + after > pause.starts_min;
        if (meetsPause) {
          clock = pause.ends_min;
          continue;
        }
        if (clock + length > open.ends_min) break;

        // Quieter the further ahead one looks, as diaries are.
        if (random() < (offset > 0 ? 0.35 : 0.6)) {
          const startsAt = zonedToInstant(date, clock, timezone);
          const endsAt = startsAt + length * MINUTE_MS;
          rows.push({
            staff_id: member.id,
            service_id: service.id,
            customer_id: pick(known.filter(({ since }) => since < startsAt)).id,
            starts_at: new Date(startsAt).toISOString(),
            ends_at: new Date(endsAt).toISOString(),
            status: statusFor(endsAt < now.getTime(), random()),
          });
        }
        // Everything starts on a quarter hour.
        clock = Math.ceil((clock + length + after) / 15) * 15;
      }
    }
  }
  return rows;
}

function statusFor(isOver, chance) {
  if (!isOver) return chance < 0.05 ? "cancelled" : "confirmed";
  if (chance < 0.05) return "no-show";
  return chance < 0.12 ? "cancelled" : "completed";
}

/** A few bookings made as strangers make them: no account, public page only. */
async function bookOnline(stack, { salon, services, today }) {
  const visitor = connect(stack);
  const { slug, timezone } = salon.business;
  const [service] = services;
  const links = [];

  for (const contact of salon.customers.slice(0, 3)) {
    const token = randomBytes(32).toString("base64url");
    let booked = false;
    // Whatever is free first; the database says what isn't.
    for (let offset = 2; offset < 20 && !booked; offset += 1) {
      for (let hour = 10; hour < 17 && !booked; hour += 1) {
        const { error } = await visitor.rpc("create_booking", {
          p_slug: slug,
          p_service_id: service.id,
          p_staff_id: null,
          p_starts_at: new Date(
            zonedToInstant(addDays(today, offset), hour * 60, timezone)
          ).toISOString(),
          p_name: contact.name,
          p_email: contact.email,
          p_phone: contact.phone,
          p_note: links.length === 0 ? "First time booking online." : "",
          p_price_cents: service.price_cents,
          p_token: token,
        });
        if (error && error.message !== "slot_unavailable") {
          throw new StackError(`Booking at ${slug}: ${error.message}`);
        }
        booked = !error;
      }
    }
    if (booked) links.push(`/booking/${token}`);
  }
  return links;
}

/** Small, fast and the same every time, which is all a made-up diary needs. */
function randomFrom(text) {
  let state = [...text].reduce(
    (hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16_777_619),
    2_166_136_261
  );
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}
