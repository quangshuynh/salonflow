import {
  CUSTOMER_NOTES,
  DEMO_BUSINESS,
  DEMO_HOURS,
  DEMO_REGULARS,
  DEMO_SERVICES,
  DEMO_TEAM,
  DEMO_TIME_ZONE,
  type DemoMember,
} from "@/features/demo/catalog";
import { FIRST_NAMES, LAST_NAMES } from "@/features/demo/names";
import type { Closure, DayWindow, Interval } from "@/features/scheduling/types";
import type { BusinessSettings } from "@/features/settings/types";
import {
  addDays,
  dayClock,
  daysBetween,
  MINUTE_MS,
  todayIn,
  weekdayOf,
  type DayClock,
  type LocalDate,
} from "@/lib/time";
import type {
  Appointment,
  AppointmentEvent,
  AppointmentStatus,
  Customer,
  Service,
} from "@/types";

export { DEMO_TIME_ZONE };

/**
 * The demo salon: six months of history and the bookings already made for the
 * weeks ahead, invented on the spot.
 *
 * Everything is derived from the calendar date, never from a random source or
 * the time the app was built. Each day's diary is therefore the same whoever
 * asks and whenever they ask: tomorrow's appointments are still there
 * tomorrow, only now they are today's.
 */

export type DemoTimeOff = {
  id: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
};

export type DemoTeamMember = DemoMember & { timeOff: DemoTimeOff[] };

export type DemoSalon = {
  business: BusinessSettings;
  hours: DayWindow[];
  closures: (Closure & { id: string })[];
  services: Service[];
  team: DemoTeamMember[];
  customers: Customer[];
  /** In order of start time. */
  appointments: Appointment[];
};

const DAYS_BACK = 190;
const DAYS_AHEAD = 24;
const EPOCH: LocalDate = "2024-01-01";
const REGULAR_COUNT = 110;
const NEW_PER_WEEK = 5;
/** How long a newcomer keeps turning up in the diary. */
const NEWCOMER_WEEKS = 12;

/** How busy each weekday is, Sunday first. Fewer people work early in the week. */
const WEEKDAY_DEMAND = [1.2, 1.15, 0.85, 0.8, 0.9, 1.05, 1.1];

/** A repeatable stream of numbers in [0, 1) for a name such as "2026-06-16/stf-1". */
function randomFor(name: string): () => number {
  // FNV-1a to turn the name into a seed, then mulberry32.
  let seed = 0x811c9dc5;
  for (let i = 0; i < name.length; i += 1) {
    seed = Math.imul(seed ^ name.charCodeAt(i), 0x01000193);
  }
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)];
}

// ── People ──────────────────────────────────────────────────────────────

type Person = { id: string; name: string; email: string; phone: string; joined: number };

function invent(index: number): Omit<Person, "id" | "joined"> {
  // The two lists have no common factor, so no pair repeats for 2,256 people.
  const first = FIRST_NAMES[index % FIRST_NAMES.length];
  const last = LAST_NAMES[index % LAST_NAMES.length];
  const digits = String(1_000_000 + ((index * 739_391) % 8_999_999)).padStart(7, "0");
  return {
    name: `${first} ${last}`,
    email: `${first}.${last}@example.com`.toLowerCase(),
    phone: `(555) ${digits.slice(0, 3)}-${digits.slice(3)}`,
  };
}

const dayClocks = new Map<LocalDate, DayClock>();

function clockOn(date: LocalDate): DayClock {
  let clock = dayClocks.get(date);
  if (!clock) {
    clock = dayClock(date, DEMO_TIME_ZONE);
    dayClocks.set(date, clock);
  }
  return clock;
}

function at(date: LocalDate, minutes: number): number {
  return clockOn(date).toInstant(minutes);
}

const regulars: Person[] = Array.from({ length: REGULAR_COUNT }, (_, index) => {
  const random = randomFor(`regular/${index}`);
  return {
    id: `cus-${index + 1}`,
    ...(DEMO_REGULARS[index] ?? invent(index)),
    joined: at(addDays(EPOCH, Math.floor(random() * 500)), 540 + Math.floor(random() * 480)),
  };
});

/** The people who first booked in a given week, counted from EPOCH. */
function newcomers(week: number): Person[] {
  const monday = addDays(EPOCH, week * 7);
  return Array.from({ length: NEW_PER_WEEK }, (_, index) => {
    const random = randomFor(`newcomer/${week}/${index}`);
    const total = FIRST_NAMES.length * LAST_NAMES.length - REGULAR_COUNT;
    return {
      id: `cus-n${week}-${index + 1}`,
      ...invent(REGULAR_COUNT + ((week * NEW_PER_WEEK + index) % total)),
      joined: at(addDays(monday, Math.floor(random() * 7)), 540 + Math.floor(random() * 600)),
    };
  });
}

function weekOf(date: LocalDate): number {
  return Math.floor(daysBetween(EPOCH, date) / 7);
}

// ── Holidays and leave ──────────────────────────────────────────────────

function holidays(year: number): (Closure & { id: string })[] {
  // The fourth Thursday of November.
  const november = `${year}-11-01`;
  const thanksgiving = addDays(november, ((4 - weekdayOf(november) + 7) % 7) + 21);
  return [
    { date: `${year}-01-01`, reason: "New Year's Day" },
    { date: `${year}-07-04`, reason: "Independence Day" },
    { date: thanksgiving, reason: "Thanksgiving" },
    { date: `${year}-12-25`, reason: "Christmas Day" },
  ].map(({ date, reason }) => ({ id: `closed-${date}`, startsOn: date, endsOn: date, reason }));
}

/** About one absence a month each: some whole days, some a couple of hours. */
function absence(person: DemoMember, date: LocalDate): DemoTimeOff | null {
  const random = randomFor(`leave/${person.id}/${date}`);
  const window = person.hours.find(({ weekday }) => weekday === weekdayOf(date));
  if (!window || random() > 0.045) return null;

  const wholeDay = random() < 0.5;
  const startsMin = wholeDay ? 0 : window.endsMin - 120;
  const endsMin = wholeDay ? 1440 : window.endsMin;
  return {
    id: `off-${person.id}-${date}`,
    startsAt: new Date(at(date, startsMin)).toISOString(),
    endsAt: new Date(at(date, endsMin)).toISOString(),
    reason: wholeDay ? "Day off" : pick(["Dentist", "Training", "School pickup"], random),
  };
}

// ── The diary ───────────────────────────────────────────────────────────

/** An appointment and everything that will ever happen to it. */
type Entry = Omit<Appointment, "status"> & {
  created: number;
  /** When a request made online is answered. */
  answered: number | null;
  /** When the customer calls it off, if they do. */
  cancelled: number | null;
  missed: boolean;
};

function overlaps(a: Interval, b: Interval): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

function diaryFor(
  person: DemoMember,
  date: LocalDate,
  leave: DemoTimeOff | null,
  people: Person[],
  seenToday: Set<string>
): Entry[] {
  const weekday = weekdayOf(date);
  const hours = person.hours.find((window) => window.weekday === weekday);
  if (!hours) return [];

  const random = randomFor(`${date}/${person.id}`);
  const clock = clockOn(date);
  const pause = person.breaks.find((window) => window.weekday === weekday);
  const blocked: Interval[] = leave
    ? [{ startsAt: Date.parse(leave.startsAt), endsAt: Date.parse(leave.endsAt) }]
    : [];
  const services = DEMO_SERVICES.filter(({ id }) => person.serviceIds.includes(id));
  // People mostly go back to whoever they saw last time.
  const own = people.filter((_, index) => DEMO_TEAM[index % DEMO_TEAM.length].id === person.id);
  const demand = person.demand * WEEKDAY_DEMAND[weekday];

  const entries: Entry[] = [];
  let minute = hours.startsMin;
  while (minute < hours.endsMin) {
    if (random() > demand) {
      minute += 15 * (1 + Math.floor(random() * 5));
      continue;
    }
    const service = pick(services, random);
    const endsMin = minute + service.durationMin;
    if (pause && minute < pause.endsMin && pause.startsMin < endsMin) {
      minute = pause.endsMin;
      continue;
    }
    const startsAt = clock.toInstant(minute);
    const endsAt = startsAt + service.durationMin * MINUTE_MS;
    const occupied = { startsAt, endsAt: endsAt + service.bufferAfterMin * MINUTE_MS };
    if (endsMin > hours.endsMin || blocked.some((taken) => overlaps(taken, occupied))) {
      minute += 15;
      continue;
    }

    const id = `apt-${date.replaceAll("-", "")}-${person.id.slice(4)}${entries.length + 1}`;
    const customer = chooseCustomer(random() < 0.8 ? own : people, startsAt, seenToday, random);
    if (customer) {
      entries.push(
        lifeOf({ id, date, startsAt, endsAt, person, service, customer, random })
      );
    }
    minute = Math.ceil((endsMin + service.bufferAfterMin) / 15) * 15;
  }
  return entries;
}

function chooseCustomer(
  candidates: Person[],
  startsAt: number,
  seenToday: Set<string>,
  random: () => number
): Person | null {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = pick(candidates, random);
    if (candidate && !seenToday.has(candidate.id) && candidate.joined < startsAt - 3_600_000) {
      seenToday.add(candidate.id);
      return candidate;
    }
  }
  return null;
}

function lifeOf({
  id,
  date,
  startsAt,
  endsAt,
  person,
  service,
  customer,
  random,
}: {
  id: string;
  date: LocalDate;
  startsAt: number;
  endsAt: number;
  person: DemoMember;
  service: Service;
  customer: Person;
  random: () => number;
}): Entry {
  // Booked anything from an hour to three weeks ahead.
  const lead = random();
  const daysAhead = lead < 0.15 ? 0 : lead < 0.45 ? 1 + Math.floor(random() * 3) : lead < 0.75 ? 4 + Math.floor(random() * 7) : 11 + Math.floor(random() * 11);
  const byDay = at(addDays(date, -daysAhead), 480 + Math.floor(random() * 780));
  const created = Math.max(
    customer.joined,
    daysAhead === 0 ? startsAt - (60 + Math.floor(random() * 240)) * MINUTE_MS : byDay
  );
  const online = random() < 0.5;
  const answered = online
    ? Math.min(created + (30 + Math.floor(random() * 1770)) * MINUTE_MS, startsAt - 30 * MINUTE_MS)
    : null;
  const fate = random();
  const settled = answered ?? created;

  return {
    id,
    customerId: customer.id,
    staffId: person.id,
    serviceId: service.id,
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(endsAt).toISOString(),
    price: service.price,
    source: online ? "online" : "staff",
    staffRequested: online ? random() < 0.65 : null,
    contactName: online ? customer.name : null,
    contactPhone: online ? customer.phone : null,
    customerNote: online && random() < 0.18 ? pick(CUSTOMER_NOTES, random) : null,
    staffNote: null,
    bufferBeforeMin: service.bufferBeforeMin,
    bufferAfterMin: service.bufferAfterMin,
    overlapAllowed: false,
    createdAt: new Date(created).toISOString(),
    created,
    answered,
    cancelled: fate < 0.06 ? settled + (startsAt - settled) * random() : null,
    missed: fate >= 0.06 && fate < 0.1,
  };
}

function statusAt(entry: Entry, now: number): AppointmentStatus {
  if (entry.cancelled !== null && now >= entry.cancelled) return "cancelled";
  if (Date.parse(entry.endsAt) <= now) return entry.missed ? "no-show" : "completed";
  if (entry.answered !== null && now < entry.answered) return "pending";
  return "confirmed";
}

function historyOf(entry: Entry, status: AppointmentStatus, now: number): AppointmentEvent[] {
  const events: AppointmentEvent[] = [];
  const add = (
    when: number,
    details: Pick<AppointmentEvent, "kind" | "actor"> & Partial<AppointmentEvent>
  ) => {
    if (when > now) return;
    events.push({
      id: `${entry.id}-${events.length + 1}`,
      actorName: details.actor === "staff" ? "Sofia Rossi" : null,
      createdAt: new Date(when).toISOString(),
      fromStatus: null,
      toStatus: null,
      fromStartsAt: null,
      toStartsAt: null,
      fromStaffId: null,
      toStaffId: null,
      ...details,
    });
  };

  const online = entry.source === "online";
  add(entry.created, {
    kind: "booked",
    actor: online ? "customer" : "staff",
    toStatus: online ? "pending" : "confirmed",
    toStartsAt: entry.startsAt,
    toStaffId: entry.staffId,
  });
  if (entry.answered !== null) {
    add(entry.answered, { kind: "status", actor: "staff", fromStatus: "pending", toStatus: "confirmed" });
  }
  if (status === "cancelled" && entry.cancelled !== null) {
    add(entry.cancelled, { kind: "status", actor: online ? "customer" : "staff", fromStatus: "confirmed", toStatus: "cancelled" });
  } else if (status === "completed" || status === "no-show") {
    add(Date.parse(entry.endsAt), { kind: "status", actor: "staff", fromStatus: "confirmed", toStatus: status });
  }
  return events;
}

// ── The salon ───────────────────────────────────────────────────────────

type Diary = {
  closures: (Closure & { id: string })[];
  team: DemoTeamMember[];
  people: Person[];
  entries: Entry[];
};

/** The last few days asked about; the diary only changes at midnight. */
const diaries = new Map<LocalDate, Diary>();

function diaryAround(today: LocalDate): Diary {
  const known = diaries.get(today);
  if (known) return known;

  const dates = Array.from({ length: DAYS_BACK + DAYS_AHEAD + 1 }, (_, index) =>
    addDays(today, index - DAYS_BACK)
  );
  const year = Number(today.slice(0, 4));
  const closures = [year - 1, year, year + 1].flatMap(holidays);
  const closed = new Set(closures.map(({ startsOn }) => startsOn));

  const firstWeek = weekOf(dates[0]) - NEWCOMER_WEEKS;
  const cohorts = new Map<number, Person[]>();
  for (let week = firstWeek; week <= weekOf(today) + 1; week += 1) {
    cohorts.set(week, newcomers(week));
  }

  const leave = new Map(DEMO_TEAM.map(({ id }) => [id, [] as DemoTimeOff[]]));
  const entries: Entry[] = [];
  for (const date of dates) {
    if (closed.has(date)) continue;
    const week = weekOf(date);
    const people = [...regulars];
    for (let back = 0; back < NEWCOMER_WEEKS; back += 1) {
      people.push(...(cohorts.get(week - back) ?? []));
    }
    const seenToday = new Set<string>();
    for (const person of DEMO_TEAM) {
      const away = absence(person, date);
      if (away) leave.get(person.id)!.push(away);
      entries.push(...diaryFor(person, date, away, people, seenToday));
    }
  }
  entries.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));

  const diary: Diary = {
    closures: closures.filter(({ endsOn }) => endsOn >= dates[0]),
    team: DEMO_TEAM.map((person) => ({ ...person, timeOff: leave.get(person.id)! })),
    people: [...regulars, ...[...cohorts.values()].flat()],
    entries,
  };
  if (diaries.size > 3) {
    diaries.clear();
    dayClocks.clear();
  }
  diaries.set(today, diary);
  return diary;
}

/**
 * The salon as it stands at `now`.
 *
 * With `knownSince`, bookings that came in after that moment are left out.
 * Once a visitor has put something in the diary, a stranger's invented
 * booking must not turn up later in the same place.
 */
export function buildDemoSalon(now: number, knownSince = now): DemoSalon {
  const diary = diaryAround(todayIn(DEMO_TIME_ZONE, now));
  const horizon = Math.min(now, knownSince);

  const appointments: Appointment[] = [];
  const booked = new Set<string>();
  for (const entry of diary.entries) {
    if (entry.created > horizon) continue;
    appointments.push(toAppointment(entry, now));
    booked.add(entry.customerId);
  }
  // Newcomers become customers by booking; regulars were there already.
  const customers = diary.people
    .filter(({ id }, index) => index < REGULAR_COUNT || booked.has(id))
    .map(toCustomer);

  return {
    business: DEMO_BUSINESS,
    hours: DEMO_HOURS,
    closures: diary.closures,
    services: DEMO_SERVICES,
    team: diary.team,
    customers: withVisits(customers, appointments, now),
    appointments,
  };
}

/** What has happened to one of the salon's own appointments, oldest first. */
export function demoHistory(appointmentId: string, now: number): AppointmentEvent[] {
  const { entries } = diaryAround(todayIn(DEMO_TIME_ZONE, now));
  const entry = entries.find(({ id }) => id === appointmentId);
  return entry ? historyOf(entry, statusAt(entry, now), now) : [];
}

function toAppointment(entry: Entry, now: number): Appointment {
  return {
    id: entry.id,
    customerId: entry.customerId,
    staffId: entry.staffId,
    serviceId: entry.serviceId,
    startsAt: entry.startsAt,
    endsAt: entry.endsAt,
    status: statusAt(entry, now),
    price: entry.price,
    source: entry.source,
    staffRequested: entry.staffRequested,
    contactName: entry.contactName,
    contactPhone: entry.contactPhone,
    customerNote: entry.customerNote,
    staffNote: entry.staffNote,
    bufferBeforeMin: entry.bufferBeforeMin,
    bufferAfterMin: entry.bufferAfterMin,
    overlapAllowed: entry.overlapAllowed,
    createdAt: entry.createdAt,
  };
}

function toCustomer({ id, name, email, phone, joined }: Person): Customer {
  return {
    id,
    name,
    email,
    phone,
    createdAt: new Date(joined).toISOString(),
    lastVisit: null,
    nextVisit: null,
    totalVisits: 0,
    totalSpent: 0,
    noShows: 0,
  };
}

/**
 * Adds each customer's visits up from the appointments, the way the
 * `customer_stats` view does for a real salon.
 */
export function withVisits(
  customers: Customer[],
  appointments: Appointment[],
  now: number
): Customer[] {
  const byId = new Map(
    customers.map((customer) => [
      customer.id,
      { ...customer, lastVisit: null, nextVisit: null, totalVisits: 0, totalSpent: 0, noShows: 0 } as Customer,
    ])
  );
  for (const { customerId, status, startsAt, price } of appointments) {
    const customer = byId.get(customerId);
    if (!customer) continue;
    if (status === "completed") {
      customer.totalVisits += 1;
      customer.totalSpent += price;
      if (!customer.lastVisit || startsAt > customer.lastVisit) customer.lastVisit = startsAt;
    } else if (status === "no-show") {
      customer.noShows += 1;
    } else if (status !== "cancelled" && Date.parse(startsAt) > now) {
      if (!customer.nextVisit || startsAt < customer.nextVisit) customer.nextVisit = startsAt;
    }
  }
  return [...byId.values()];
}
