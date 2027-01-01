import type { BookableService, BookableStaff, SalonPage } from "@/features/booking/types";

/**
 * What a customer has chosen so far. It lives in the page's address, so the
 * back button undoes the last choice and a reload loses nothing. Who they are
 * never goes there; see draft.ts.
 */

const STEPS = ["service", "staff", "time", "details", "review"] as const;
export type BookingStep = (typeof STEPS)[number];

/** How "I don't mind who" is written in the address. */
const ANYONE = "any";

export type Selection = {
  service: BookableService | null;
  /** Undefined until they've said; null for anyone who is available. */
  staff: BookableStaff | null | undefined;
  /** Everyone who does the chosen service. */
  performers: BookableStaff[];
  startsAt: string | null;
  step: BookingStep;
};

type Menu = Pick<SalonPage, "services" | "staff">;

export function performersOf({ staff }: Menu, serviceId: string): BookableStaff[] {
  return staff.filter(({ serviceIds }) => serviceIds.includes(serviceId));
}

/** The steps this booking takes. Asking who is pointless when it's one person. */
export function stepsFor(performers: BookableStaff[]): BookingStep[] {
  return STEPS.filter((step) => step !== "staff" || performers.length !== 1);
}

function readTime(value: string | null, now: number): string | null {
  const instant = value ? Date.parse(value) : NaN;
  if (Number.isNaN(instant) || instant <= now) return null;
  return new Date(instant).toISOString();
}

/**
 * Reads the address against what the salon offers right now. Anything that
 * no longer fits is dropped, and so is whatever depended on it.
 */
export function readSelection(
  params: Pick<URLSearchParams, "get">,
  menu: Menu,
  now: number
): Selection {
  const wanted = menu.services.find(({ id }) => id === params.get("service")) ?? null;
  const performers = wanted ? performersOf(menu, wanted.id) : [];
  const service = performers.length > 0 ? wanted : null;

  let staff: Selection["staff"];
  if (service) {
    if (performers.length === 1 || params.get("staff") === ANYONE) staff = null;
    else staff = performers.find(({ id }) => id === params.get("staff"));
  }
  const startsAt = staff === undefined ? null : readTime(params.get("at"), now);

  const steps = stepsFor(performers);
  const unanswered = !service
    ? "service"
    : staff === undefined
      ? "staff"
      : startsAt === null
        ? "time"
        : null;
  // As far as they can get with what's chosen, and where they go by default.
  const furthest = steps.indexOf(unanswered ?? "review");
  const asked = steps.findIndex((step) => step === params.get("step"));
  const step =
    asked >= 0 && asked <= furthest ? steps[asked] : (unanswered ?? "details");

  return { service, staff, performers, startsAt, step };
}

/** The address for a set of choices at a step, without the question mark. */
export function selectionQuery(
  {
    service,
    staff,
    startsAt,
  }: {
    service: Pick<BookableService, "id"> | null;
    staff: Pick<BookableStaff, "id"> | null | undefined;
    startsAt: string | null;
  },
  step: BookingStep
): string {
  const params = new URLSearchParams();
  if (service) {
    params.set("service", service.id);
    if (staff !== undefined) params.set("staff", staff?.id ?? ANYONE);
    if (startsAt) params.set("at", startsAt);
    params.set("step", step);
  }
  return params.toString();
}
