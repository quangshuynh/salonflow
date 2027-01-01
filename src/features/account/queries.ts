import "server-only";

import { appointmentsCsv, customersCsv, exportFileName } from "@/features/account/export";
import { getAppointmentsBetween } from "@/features/appointments/queries";
import { getAllCustomers } from "@/features/customers/queries";
import { getSalonSchedule } from "@/features/scheduling/queries";
import { getServices } from "@/features/services/queries";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { getStaff, getStaffServices } from "@/features/staff/queries";

export type ExportFile = { name: string; type: string; body: string };

/** Before the first appointment and after the last, whenever those are. */
const ALWAYS = [0, Date.UTC(9999, 0, 1)] as const;

const getAllAppointments = () => getAppointmentsBetween(...ALWAYS);

/** The whole salon in one file, for moving it somewhere else. */
async function everything(): Promise<string> {
  const [settings, now, schedule, services, team, performs, customers, appointments] =
    await Promise.all([
      getBusinessSettings(),
      getNow(),
      getSalonSchedule(...ALWAYS),
      getServices(),
      getStaff(),
      getStaffServices(),
      getAllCustomers(),
      getAllAppointments(),
    ]);
  return JSON.stringify(
    {
      exportedAt: new Date(now).toISOString(),
      salon: settings,
      openingHours: schedule.hours,
      closedDays: schedule.closures,
      services,
      team: team.map((member) => ({
        ...member,
        serviceIds: performs[member.id] ?? [],
        schedule: schedule.team.find(({ staffId }) => staffId === member.id),
      })),
      customers,
      // Each names its customer, service and person by id; they are all above.
      appointments: appointments.map((appointment) => ({
        ...appointment,
        customer: undefined,
        staff: undefined,
        service: undefined,
      })),
    },
    null,
    2
  );
}

const FILES: Record<string, { type: string; build: (timeZone: string) => Promise<string> }> = {
  "customers.csv": {
    type: "text/csv; charset=utf-8",
    build: async (timeZone) => customersCsv(await getAllCustomers(), timeZone),
  },
  "appointments.csv": {
    type: "text/csv; charset=utf-8",
    build: async (timeZone) => appointmentsCsv(await getAllAppointments(), timeZone),
  },
  "everything.json": { type: "application/json", build: everything },
};

/** A file of the salon's own records, or null if there is no such file. */
export async function getExport(file: string): Promise<ExportFile | null> {
  if (!Object.hasOwn(FILES, file)) return null;
  const { type, build } = FILES[file];
  const [{ name, timeZone }, now] = await Promise.all([getBusinessSettings(), getNow()]);
  return {
    name: exportFileName(file, { salon: name, timeZone, now }),
    type,
    body: await build(timeZone),
  };
}
