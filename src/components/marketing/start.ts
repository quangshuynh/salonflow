import { DEMO_BUSINESS } from "@/features/demo/catalog";
import { bookingPath } from "@/features/booking/paths";
import { MARKETING_NAV } from "@/lib/constants";
import { getSupabaseEnv } from "@/lib/db/env";

type Start = {
  label: string;
  href: string;
  note: string;
  /** For people who have been here before. */
  back: { label: string; href: string };
  /** The other thing worth trying. */
  second: { label: string; href: string };
  pricing: string;
  closing: string;
};

const DEMO: Start = {
  label: "Explore the demo",
  href: "/dashboard",
  note: "The demo runs on sample data, and you don't need an account.",
  back: { label: "Open dashboard", href: "/dashboard" },
  second: { label: "Book as a customer", href: bookingPath(DEMO_BUSINESS.slug ?? "") },
  pricing:
    "What we plan to charge at launch. Nothing can be bought yet, and everything not marked as planned is open in the demo.",
  closing:
    "Book a visit as a customer, then find it on the salon's calendar. A full day of sample data is already loaded.",
};

const ACCOUNTS: Start = {
  label: "Create your account",
  href: "/signup",
  note: "Free while SalonFlow is in preview. We don't ask for a card.",
  back: { label: "Sign in", href: "/login" },
  second: { label: "See features", href: "/#features" },
  pricing:
    "What we plan to charge at launch. Nothing can be bought yet: every salon is on a free preview, with everything not marked as planned.",
  closing: "Add your services and hours, and share your booking page the same day.",
};

/**
 * What the front page invites people to. Without a database this is the
 * demo; with one there are accounts to open, and no sample data to explore.
 *
 * For server components: in the browser this would bring the demo along.
 */
export const START = getSupabaseEnv() ? ACCOUNTS : DEMO;
export const IS_DEMO = START === DEMO;

/** Every link of the front page, where there is room for one list. */
export const LINKS = [...MARKETING_NAV, { title: START.back.label, href: START.back.href }];
