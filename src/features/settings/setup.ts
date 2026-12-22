import type { BookingOptions } from "@/features/appointments/options";
import type { DayWindow } from "@/features/scheduling/types";
import type { BusinessSettings } from "@/features/settings/types";

export type SetupStep = {
  id: "time-zone" | "hours" | "services" | "team" | "online-booking";
  title: string;
  /** Why it matters, or what goes wrong without it. */
  why: string;
  href: string;
  done: boolean;
};

/** Until a salon picks a zone it has this one, which nobody lives in. */
const UNSET_TIME_ZONE = "UTC";

/** What a salon needs before customers can book, in the order that works. */
export function setupSteps({
  settings: { timeZone, onlineBookingEnabled },
  hours,
  services,
  team,
  performs,
}: {
  settings: Pick<BusinessSettings, "timeZone" | "onlineBookingEnabled">;
  hours: DayWindow[];
} & BookingOptions): SetupStep[] {
  const menu = new Set(services.filter(({ isActive }) => isActive).map(({ id }) => id));
  const performed = team.some(
    ({ id, isActive }) => isActive && performs[id]?.some((service) => menu.has(service))
  );
  return [
    {
      id: "time-zone",
      title: "Choose your time zone",
      why: "Every appointment is shown on your salon's clock.",
      href: "/settings#time-zone",
      done: timeZone !== UNSET_TIME_ZONE,
    },
    {
      id: "hours",
      title: "Set your opening hours",
      why: "Customers are only offered times you're open.",
      href: "/settings#hours",
      done: hours.length > 0,
    },
    {
      id: "services",
      title: "Add your services",
      why: "With what each costs and how long it takes.",
      href: "/services",
      done: menu.size > 0,
    },
    {
      id: "team",
      title: "Add your team",
      why: "And say which services each person performs.",
      href: "/staff",
      done: performed,
    },
    {
      id: "online-booking",
      title: "Turn on online booking",
      why: "Your booking page gets an address you can share.",
      href: "/settings#online-booking",
      done: onlineBookingEnabled,
    },
  ];
}
