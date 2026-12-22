import type { BusinessSettings } from "@/features/settings/types";
import type { DayWindow } from "@/features/scheduling/types";
import type { Service, StaffMember } from "@/types";

/**
 * The parts of the demo salon that don't change from day to day. Everyone
 * here is invented: addresses use example.com and phone numbers use 555.
 */

export const DEMO_TIME_ZONE = "America/Los_Angeles";

export const DEMO_BUSINESS: BusinessSettings = {
  name: "Glow & Co. Beauty Studio",
  email: "hello@glowandco.example.com",
  phone: "(555) 010-2030",
  address: "123 Main St, San Jose, CA 95112",
  timeZone: DEMO_TIME_ZONE,
  slug: "glow-and-co",
  about:
    "A neighborhood studio for hair, nails, lashes and skin. Five of us, one long-running playlist, and coffee while you wait.",
  brandColor: "emerald",
  onlineBookingEnabled: true,
  bookingIntervalMin: 15,
  bookingMinNoticeMin: 60,
  bookingMaxAdvanceDays: 60,
  bookingChangeNoticeMin: 24 * 60,
  bookingAutoConfirm: false,
};

const SUNDAY = 0;
const [MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY, SATURDAY] = [1, 2, 3, 4, 5, 6];

function on(weekdays: number[], startHour: number, endHour: number): DayWindow[] {
  return weekdays.map((weekday) => ({
    weekday,
    startsMin: startHour * 60,
    endsMin: endHour * 60,
  }));
}

export const DEMO_HOURS: DayWindow[] = [
  ...on([SUNDAY], 10, 16),
  ...on([MONDAY, TUESDAY, WEDNESDAY, THURSDAY], 9, 18),
  ...on([FRIDAY], 9, 19),
  ...on([SATURDAY], 9, 18),
];

type ServiceSeed = Pick<
  Service,
  "id" | "name" | "category" | "durationMin" | "price" | "description"
> & { bufferAfterMin?: number };

const SERVICE_SEEDS: ServiceSeed[] = [
  { id: "srv-1", name: "Women's Haircut", category: "hair", durationMin: 45, price: 55, description: "Consultation, wash, cut and a quick dry." },
  { id: "srv-2", name: "Full Color", category: "hair", durationMin: 90, price: 120, bufferAfterMin: 15, description: "All-over color, roots to ends, with a gloss to finish." },
  { id: "srv-3", name: "Blowout & Style", category: "hair", durationMin: 30, price: 40, description: "Wash and blow-dry, styled smooth or with volume." },
  { id: "srv-4", name: "Gel Manicure", category: "nails", durationMin: 45, price: 50, description: "Shape, cuticle care and gel polish that lasts about two weeks." },
  { id: "srv-5", name: "Spa Pedicure", category: "nails", durationMin: 60, price: 65, bufferAfterMin: 10, description: "Warm soak, scrub, massage and polish." },
  { id: "srv-6", name: "Classic Lash Set", category: "lashes", durationMin: 90, price: 130, bufferAfterMin: 15, description: "One extension per natural lash. Please arrive without eye makeup." },
  { id: "srv-7", name: "Men's Cut & Beard Trim", category: "barber", durationMin: 40, price: 45, bufferAfterMin: 5, description: "Clipper or scissor cut, beard shaped and lined up." },
  { id: "srv-8", name: "Signature Facial", category: "spa", durationMin: 60, price: 95, bufferAfterMin: 15, description: "Cleanse, exfoliation, mask and massage, chosen for your skin." },
];

export const DEMO_SERVICES: Service[] = SERVICE_SEEDS.map((seed) => ({
  bufferBeforeMin: 0,
  bufferAfterMin: 0,
  isActive: true,
  onlineBooking: true,
  ...seed,
}));

export type DemoMember = StaffMember & {
  serviceIds: string[];
  /** The hours they actually work, whoever sets them. */
  hours: DayWindow[];
  breaks: DayWindow[];
  /** How much of a normal day tends to be booked, 0 to 1. */
  demand: number;
};

function member(
  id: string,
  name: string,
  role: StaffMember["role"],
  details: Pick<DemoMember, "serviceIds" | "demand"> & {
    hours?: DayWindow[];
    /** Start of a daily break and its length, in minutes. */
    pause: [startsMin: number, lengthMin: number];
  }
): DemoMember {
  const hours = details.hours ?? DEMO_HOURS;
  const [startsMin, lengthMin] = details.pause;
  return {
    id,
    name,
    role,
    initials: name.split(" ").map((part) => part[0]).join(""),
    isActive: true,
    onlineBooking: true,
    followsBusinessHours: details.hours === undefined,
    serviceIds: details.serviceIds,
    demand: details.demand,
    hours,
    breaks: hours.map(({ weekday }) => ({
      weekday,
      startsMin,
      endsMin: startsMin + lengthMin,
    })),
  };
}

export const DEMO_TEAM: DemoMember[] = [
  member("stf-1", "Mai Tran", "nail-tech", {
    serviceIds: ["srv-4", "srv-5"],
    demand: 0.5,
    hours: on([TUESDAY, WEDNESDAY, THURSDAY, FRIDAY, SATURDAY], 9, 18),
    pause: [750, 45],
  }),
  member("stf-2", "Jessica Alvarez", "stylist", {
    serviceIds: ["srv-1", "srv-2", "srv-3"],
    demand: 0.46,
    hours: [
      ...on([MONDAY, TUESDAY, THURSDAY], 9, 18),
      ...on([FRIDAY], 10, 19),
      ...on([SATURDAY], 9, 17),
    ],
    pause: [780, 30],
  }),
  member("stf-3", "Marcus Lee", "barber", {
    serviceIds: ["srv-7"],
    demand: 0.38,
    hours: [
      ...on([SUNDAY], 10, 16),
      ...on([WEDNESDAY, THURSDAY], 10, 18),
      ...on([FRIDAY], 11, 19),
      ...on([SATURDAY], 9, 18),
    ],
    pause: [840, 30],
  }),
  member("stf-4", "Linh Pham", "esthetician", {
    serviceIds: ["srv-4", "srv-6", "srv-8"],
    demand: 0.52,
    hours: [
      ...on([SUNDAY], 10, 16),
      ...on([MONDAY, TUESDAY, WEDNESDAY, THURSDAY], 9, 17),
    ],
    pause: [720, 30],
  }),
  member("stf-5", "Sofia Rossi", "manager", {
    serviceIds: ["srv-1", "srv-3"],
    demand: 0.22,
    pause: [810, 60],
  }),
];

/** Long-standing customers, in the order the demo has always listed them. */
export const DEMO_REGULARS: { name: string; email: string; phone: string }[] = [
  { name: "Emily Chen", email: "emily.chen@example.com", phone: "(555) 201-4478" },
  { name: "Sarah Kim", email: "sarah.kim@example.com", phone: "(555) 342-9910" },
  { name: "David Nguyen", email: "d.nguyen@example.com", phone: "(555) 887-2301" },
  { name: "Rachel Torres", email: "rachel.t@example.com", phone: "(555) 456-7823" },
  { name: "Amanda Foster", email: "afoster@example.com", phone: "(555) 990-1122" },
  { name: "James Park", email: "jpark@example.com", phone: "(555) 234-5566" },
  { name: "Olivia Bennett", email: "olivia.b@example.com", phone: "(555) 678-3344" },
  { name: "Nina Patel", email: "nina.patel@example.com", phone: "(555) 112-8899" },
  { name: "Grace Liu", email: "grace.liu@example.com", phone: "(555) 445-6677" },
  { name: "Hannah Wright", email: "h.wright@example.com", phone: "(555) 778-9900" },
];

export const FIRST_NAMES = [
  "Ava", "Noah", "Priya", "Lucas", "Zoe", "Omar", "Chloe", "Diego", "Isla", "Ethan",
  "Leila", "Caleb", "Mina", "Andre", "Tessa", "Hugo", "Naomi", "Felix", "Carmen", "Jonah",
  "Yuki", "Bianca", "Theo", "Farah", "Miles", "Elena", "Kofi", "Ruby", "Mateo", "Ingrid",
  "Rohan", "Celeste", "Dmitri", "Paige", "Tariq", "Gemma", "Santiago", "Willa", "Kenji", "Dana",
  "Amara", "Reid", "Simone", "Victor", "Anika", "Joel", "Marisol", "Owen",
];

export const LAST_NAMES = [
  "Abbott", "Reyes", "Okafor", "Lindgren", "Shah", "Moreau", "Castillo", "Hughes", "Tanaka", "Brooks",
  "Silva", "Novak", "Haddad", "Price", "Ortega", "Walsh", "Banerjee", "Fischer", "Coleman", "Duarte",
  "Mbeki", "Larsen", "Vega", "Osborne", "Yamada", "Klein", "Farouk", "Doyle", "Santos", "Iverson",
  "Mehta", "Boyd", "Petrov", "Quinn", "Romero", "Sato", "Tucker", "Ueda", "Vance", "Whitaker",
  "Xiong", "York", "Zimmer", "Acosta", "Blair", "Cho", "Delgado",
];

/** What customers write when they book online. */
export const CUSTOMER_NOTES = [
  "First visit, a friend recommended you!",
  "Please use fragrance-free products if you can.",
  "I might be five minutes late, coming straight from work.",
  "Same as last time, please.",
  "Could we go a little shorter than usual?",
  "It's for a wedding on the weekend.",
];
