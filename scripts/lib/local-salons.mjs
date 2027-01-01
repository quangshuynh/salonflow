/**
 * Three salons that have nothing to do with each other, for the local stack.
 * Each is set up differently on purpose: another time zone, another way of
 * taking bookings, another accent. One customer goes to two of them, and one
 * phone number belongs to two different people.
 *
 * Everyone is invented. Addresses use example.com and phone numbers 555.
 */

const [SUN, MON, TUE, WED, THU, FRI, SAT] = [0, 1, 2, 3, 4, 5, 6];

const on = (weekdays, startHour, endHour) =>
  weekdays.map((weekday) => ({
    weekday,
    starts_min: startHour * 60,
    ends_min: endHour * 60,
  }));

/** Books at two of the salons, which must never find that out. */
const SHARED_CUSTOMER = {
  name: "Casey Morgan",
  email: "casey.morgan@example.com",
  phone: "(555) 010-7001",
};

export const LOCAL_SALONS = [
  {
    key: "harbor",
    /** How many customers it has besides the ones listed. */
    regulars: 84,
    owner: { name: "Renata Cruz", email: "owner@harborandvine.example.com" },
    business: {
      name: "Harbor & Vine Salon",
      email: "hello@harborandvine.example.com",
      phone: "(555) 010-3100",
      address: "48 Commercial St, Portland, ME 04101",
      timezone: "America/New_York",
      slug: "harbor-and-vine",
      about: "Cuts, color and quiet Tuesdays, two minutes from the ferry.",
      brand_color: "sky",
      booking_min_notice_min: 60,
      booking_auto_confirm: true,
      online_booking_enabled: true,
    },
    hours: [...on([TUE, WED, THU, FRI], 9, 19), ...on([SAT], 9, 17)],
    closures: [{ inDays: 24, length: 2, reason: "Staff training" }],
    services: [
      { name: "Haircut", category: "hair", duration_min: 45, price_cents: 6200, description: "Wash, cut and a rough dry." },
      { name: "Root Touch-Up", category: "hair", duration_min: 75, price_cents: 9500, buffer_after_min: 15, description: "Color at the roots, blended through." },
      { name: "Balayage", category: "hair", duration_min: 150, price_cents: 21000, buffer_after_min: 15, description: "Hand-painted lights, toned and dried." },
      { name: "Brow Shape", category: "spa", duration_min: 20, price_cents: 2400, description: "Waxed or tweezed, as you like." },
    ],
    staff: [
      { name: "Renata Cruz", role: "manager", performs: ["Haircut", "Balayage"] },
      { name: "Tomas Berg", role: "stylist", performs: ["Haircut", "Root Touch-Up"], breaks: on([TUE, WED, THU, FRI, SAT], 13, 14), away: { inDays: 10, length: 3, reason: "Visiting family" } },
      { name: "Imani Clarke", role: "stylist", performs: ["Haircut", "Root Touch-Up", "Balayage", "Brow Shape"], hours: on([WED, THU, FRI, SAT], 10, 17) },
    ],
    customers: [
      SHARED_CUSTOMER,
      { name: "Dale Whitcomb", email: "dale.w@example.com", phone: "(555) 010-7100" },
      { name: "Ines Carvalho", email: "ines.c@example.com", phone: "(555) 010-7101" },
      { name: "Ray Dubois", email: "ray.dubois@example.com", phone: "(555) 010-7102" },
      { name: "Mara Lindqvist", email: "mara.l@example.com", phone: "(555) 010-7103" },
      { name: "Percy O'Neill", email: "percy.oneill@example.com", phone: "(555) 010-7104" },
      { name: "Yara Haddad", email: "yara.h@example.com", phone: "(555) 010-7105" },
      { name: "Glenn Ishikawa", email: "glenn.i@example.com", phone: "(555) 010-7106" },
    ],
  },
  {
    key: "northside",
    regulars: 130,
    owner: { name: "Curtis Bell", email: "owner@northsidebarbers.example.com" },
    business: {
      name: "Northside Barbers",
      email: "chair@northsidebarbers.example.com",
      phone: "(555) 010-3200",
      address: "2210 N Milwaukee Ave, Chicago, IL 60647",
      timezone: "America/Chicago",
      slug: "northside-barbers",
      about: "Three chairs and a radio. Kids welcome.",
      brand_color: "slate",
      booking_min_notice_min: 30,
      booking_change_notice_min: 240,
      // Curtis likes to look at each one first.
      booking_auto_confirm: false,
      online_booking_enabled: true,
    },
    hours: on([SUN, MON, TUE, WED, THU, FRI, SAT], 8, 20),
    closures: [{ inDays: 40, length: 1, reason: "New floor" }],
    services: [
      { name: "Fade", category: "barber", duration_min: 40, price_cents: 3800, buffer_after_min: 5, description: "Skin, low or mid, with a line-up." },
      { name: "Beard Trim", category: "barber", duration_min: 20, price_cents: 2000, description: "Shaped, lined and oiled." },
      { name: "Hot Towel Shave", category: "barber", duration_min: 35, price_cents: 3500, buffer_after_min: 5, description: "Straight razor, two towels, no hurry." },
    ],
    staff: [
      { name: "Curtis Bell", role: "manager", performs: ["Fade", "Beard Trim", "Hot Towel Shave"], breaks: on([SUN, MON, TUE, WED, THU, FRI, SAT], 12, 13) },
      { name: "Andre Fuller", role: "barber", performs: ["Fade", "Beard Trim"], hours: on([MON, TUE, WED, THU, FRI], 8, 16), away: { inDays: 5, length: 1, reason: "Dentist" } },
    ],
    customers: [
      SHARED_CUSTOMER,
      // The number is one of Harbor & Vine's customers' too.
      { name: "Terrence Whitcomb", email: "terrence.w@example.com", phone: "(555) 010-7100" },
      { name: "Marco Silvestri", email: "marco.s@example.com", phone: "(555) 010-7201" },
      { name: "Jun Watanabe", email: "jun.w@example.com", phone: "(555) 010-7202" },
      { name: "Eli Rosen", email: "eli.rosen@example.com", phone: "(555) 010-7203" },
      { name: "Dominic Achebe", email: "dom.achebe@example.com", phone: "(555) 010-7204" },
    ],
  },
  {
    key: "lumen",
    regulars: 38,
    owner: { name: "Sunita Rao", email: "owner@lumenskin.example.com" },
    business: {
      name: "Lumen Skin & Lash",
      email: "studio@lumenskin.example.com",
      phone: "(555) 010-3300",
      address: "901 E Roosevelt St, Phoenix, AZ 85006",
      // Never changes its clocks.
      timezone: "America/Phoenix",
      slug: "lumen-skin",
      about: "Facials and lashes by appointment.",
      brand_color: "violet",
      booking_auto_confirm: true,
      // Everything is ready, but customers can't book yet.
      online_booking_enabled: false,
    },
    hours: on([MON, WED, FRI, SAT], 10, 18),
    closures: [{ inDays: 18, length: 2, reason: "Trade show" }],
    services: [
      { name: "Lash Fill", category: "lashes", duration_min: 60, price_cents: 7000, buffer_after_min: 10, description: "Two to three weeks after a full set." },
      { name: "Clarifying Facial", category: "spa", duration_min: 60, price_cents: 9000, buffer_after_min: 15, description: "Steam, extraction and a cooling mask." },
    ],
    staff: [
      { name: "Sunita Rao", role: "esthetician", performs: ["Lash Fill", "Clarifying Facial"], hours: [...on([MON, WED, FRI], 10, 18), ...on([SAT], 10, 15)], breaks: on([MON, WED, FRI], 13, 14), away: { inDays: 30, length: 4, reason: null } },
    ],
    customers: [
      { name: "Beatriz Nolan", email: "bea.nolan@example.com", phone: "(555) 010-7300" },
      { name: "Fern Abara", email: "fern.a@example.com", phone: "(555) 010-7301" },
      { name: "Kit Sorensen", email: "kit.s@example.com", phone: "(555) 010-7302" },
    ],
  },
];
