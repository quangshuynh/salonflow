import "server-only";

import { getServices } from "@/features/services/queries";
import { getStaff, getStaffServices } from "@/features/staff/queries";
import type { Service, StaffMember } from "@/types";

/** What can be booked, and with whom. */
export type BookingOptions = {
  services: Service[];
  team: StaffMember[];
  /** The services each person performs, by staff id. */
  performs: Record<string, string[]>;
};

export async function getBookingOptions(): Promise<BookingOptions> {
  const [services, team, performs] = await Promise.all([
    getServices(),
    getStaff(),
    getStaffServices(),
  ]);
  return { services, team, performs };
}
