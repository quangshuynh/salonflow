import "server-only";

import {
  buildReport,
  reportPeriod,
  summariseDay,
  type DaySummary,
  type Report,
  type ReportDays,
} from "@/features/analytics/reports";
import type { CalendarDay } from "@/features/appointments/calendar";
import {
  getAppointmentsBetween,
  getCalendar,
  getOpenRequests,
  getTodaysAppointments,
  hasAppointmentsBefore,
} from "@/features/appointments/queries";
import { countCustomersSince } from "@/features/customers/queries";
import { getSalonSchedule } from "@/features/scheduling/queries";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { getStaff } from "@/features/staff/queries";
import { addDays, todayIn, zonedToInstant, type LocalDate } from "@/lib/time";
import type { AppointmentRequest, AppointmentWithRelations } from "@/types";

export type Today = {
  date: LocalDate;
  closed: CalendarDay["closed"];
  summary: DaySummary;
  /** Everything booked for today, whatever became of it, in order. */
  appointments: AppointmentWithRelations[];
  team: CalendarDay["columns"];
  /** Requests nobody has answered yet, for any day. */
  requests: AppointmentRequest[];
  /** People who became customers in the last week. */
  newCustomers: number;
};

/** What somebody opening the salon needs to know. */
export async function getToday(): Promise<Today> {
  const [{ timeZone }, now] = await Promise.all([getBusinessSettings(), getNow()]);
  const date = todayIn(timeZone, now);
  const [{ days }, appointments, requests, newCustomers] = await Promise.all([
    getCalendar({ date, view: "day", staffId: null }),
    getTodaysAppointments(),
    getOpenRequests(),
    countCustomersSince(zonedToInstant(addDays(date, -6), 0, timeZone)),
  ]);
  return {
    date,
    closed: days[0].closed,
    summary: summariseDay(appointments, now),
    appointments,
    team: days[0].columns,
    requests,
    newCustomers,
  };
}

/** The last `days` days, today included, beside the same stretch before them. */
export async function getReport(
  days: ReportDays
): Promise<Report & { previousFrom: LocalDate; previousTo: LocalDate }> {
  const [{ timeZone }, now] = await Promise.all([getBusinessSettings(), getNow()]);
  const { from, start, end, previousFrom, previousTo, previousStart, previousEnd } =
    reportPeriod(now, days, timeZone);

  const [comparable, appointments, team, schedule] = await Promise.all([
    hasAppointmentsBefore(previousStart),
    getAppointmentsBetween(previousStart, end),
    getStaff(),
    getSalonSchedule(start, end),
  ]);
  const startingIn = (since: number, until: number) =>
    appointments.filter(({ startsAt }) => {
      const at = Date.parse(startsAt);
      return since <= at && at < until;
    });

  const report = buildReport({
    current: startingIn(start, end),
    // Next to a stretch the salon wasn't there for all of, anything is growth.
    previous: comparable ? startingIn(previousStart, previousEnd) : [],
    from,
    days,
    timeZone,
    team,
    schedule,
  });
  return { ...report, previousFrom, previousTo };
}
