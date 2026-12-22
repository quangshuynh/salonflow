import "server-only";

import { sampleEmails, type SampleEmail } from "@/features/notifications/samples";
import { getServices } from "@/features/services/queries";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { getStaff, getStaffServices } from "@/features/staff/queries";

/** Every message the salon's customers would get, about something it really offers. */
export async function getSampleEmails(): Promise<SampleEmail[]> {
  const [settings, now, services, team, performs] = await Promise.all([
    getBusinessSettings(),
    getNow(),
    getServices(),
    getStaff(),
    getStaffServices(),
  ]);
  for (const service of services) {
    if (!service.isActive || !service.onlineBooking) continue;
    const staff = team.find(({ id, isActive }) => isActive && performs[id]?.includes(service.id));
    if (!staff) continue;
    const about = { service: service.name, staff: staff.name, price: service.price };
    return sampleEmails({ settings, about, now });
  }
  return sampleEmails({ settings, about: null, now });
}
