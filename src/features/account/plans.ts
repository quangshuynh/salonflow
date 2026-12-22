/**
 * What each plan is called, costs and allows: the price list, and the name a
 * salon sees for the plan it is on.
 *
 * None of these can be bought yet. Every salon is on the free preview, which
 * has no limits. The database keeps each salon to the number of people on its
 * own `subscriptions` row, so whatever puts a salon on one of these plans
 * writes that number there: docs/accounts.md.
 */

export type Plan = {
  /** As in `subscriptions.plan`. */
  id: string;
  name: string;
  /** Dollars a month. */
  price: number;
  description: string;
  /** People on the team at one time; null for as many as they like. */
  staffLimit: number | null;
  features: {
    label: string;
    /** Not built yet, and has to say so wherever it is listed. */
    planned?: boolean;
  }[];
  highlighted?: boolean;
};

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    price: 29,
    description: "For independent stylists and single chairs.",
    staffLimit: 3,
    features: [
      { label: "1 location" },
      { label: "Up to 3 staff members" },
      { label: "Online booking page" },
      { label: "Scheduling & calendar" },
      { label: "Customer directory" },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: 59,
    description: "For growing salons that live by the book.",
    highlighted: true,
    staffLimit: null,
    features: [
      { label: "Everything in Starter" },
      { label: "Unlimited staff" },
      { label: "Revenue reports" },
      { label: "Service menu management" },
      { label: "Priority support", planned: true },
    ],
  },
  {
    id: "business",
    name: "Business",
    price: 99,
    description: "For multi-location studios and franchises.",
    staffLimit: null,
    features: [
      { label: "Everything in Pro" },
      { label: "Data export" },
      { label: "Multiple locations", planned: true },
      { label: "Staff permissions", planned: true },
    ],
  },
];

/** What the plan everybody starts on is called in the database. */
export const PREVIEW = "preview";

export function planName(id: string): string {
  if (id === PREVIEW) return "Free preview";
  return PLANS.find((plan) => plan.id === id)?.name ?? id.charAt(0).toUpperCase() + id.slice(1);
}
