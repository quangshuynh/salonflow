"use client";

import { useAppointmentDesk } from "@/components/appointments/appointment-desk";
import { StatusBadge } from "@/components/appointments/status";
import { useNow, useTimeZone } from "@/components/shared/salon-clock";
import { groupByDay } from "@/features/appointments/helpers";
import { formatDate, formatDay, formatMoney, formatTime } from "@/lib/format";
import { addDays, todayIn, type LocalDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { AppointmentWithRelations } from "@/types";

type AppointmentListProps = {
  appointments: AppointmentWithRelations[];
  /** What a row is headed by: whose visit it is, or, on their own page, what for. */
  by?: "customer" | "service";
};

/** What it is headed by, what it is for (once there is room), the price and the status. */
const COLUMNS = {
  customer:
    "grid-cols-[4.25rem_1fr] @xs:grid-cols-[4.25rem_1fr_auto] @md:grid-cols-[4.5rem_1fr_auto_7rem] @3xl:grid-cols-[4.5rem_1fr_1.6fr_4rem_7rem]",
  service:
    "grid-cols-1 @xs:grid-cols-[1fr_auto] @md:grid-cols-[1fr_auto_7rem] @3xl:grid-cols-[11rem_1fr_4rem_7rem]",
};

/**
 * Appointments as rows that open the appointment. Rows go by the room they
 * have rather than the window's width, so the calendar on a phone, today's
 * schedule beside the team, and a customer's history all look the same.
 */
export function AppointmentList({ appointments, by = "customer" }: AppointmentListProps) {
  const timeZone = useTimeZone();
  const { view } = useAppointmentDesk();

  return (
    <ul className="@container divide-y rounded-xl border">
      {appointments.map((appointment) => {
        const { id, startsAt, customer, service, staff, status, price } = appointment;
        const time = formatTime(startsAt, timeZone);
        return (
          <li key={id}>
            <button
              type="button"
              onClick={() => view(appointment)}
              className={cn(
                "grid w-full items-start gap-x-4 px-4 py-3 text-left text-sm outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset @3xl:items-center",
                COLUMNS[by]
              )}
            >
              {by === "customer" ? (
                <>
                  <span className="font-medium tabular-nums">{time}</span>
                  <span className="min-w-0 font-medium">{customer.name}</span>
                </>
              ) : (
                <span className="min-w-0 tabular-nums">
                  <span className="font-medium">{formatDate(startsAt, timeZone)}</span>{" "}
                  <span className="text-muted-foreground">{time}</span>
                </span>
              )}
              <span
                className={cn(
                  "col-end-[-1] row-start-2 min-w-0 text-muted-foreground @3xl:col-start-[-4] @3xl:col-end-[-3] @3xl:row-start-1",
                  by === "customer" ? "col-start-2" : "col-start-1"
                )}
              >
                {service.name} with {staff.name}
              </span>
              <span className="col-start-[-3] row-start-1 hidden text-right tabular-nums @md:block">
                {formatMoney(price)}
              </span>
              {/* On the smallest phones there is only room for it underneath. */}
              <span className="col-start-[-2] flex pt-1.5 @xs:row-start-1 @xs:justify-end @xs:pt-0">
                <StatusBadge status={status} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The same rows under the day each falls on. */
export function AppointmentsByDay({ appointments }: { appointments: AppointmentWithRelations[] }) {
  const timeZone = useTimeZone();
  const today = todayIn(timeZone, useNow());
  // Grouping sorts by time; a list of the past is latest first.
  const latestFirst =
    appointments.length > 1 && appointments[0].startsAt > appointments[1].startsAt;
  const days = groupByDay(appointments, timeZone);
  if (latestFirst) days.reverse();

  return (
    <div className="flex flex-col gap-6">
      {days.map(({ date, appointments: list }) => (
        <section key={date} aria-labelledby={`appointments-${date}`}>
          <h2 id={`appointments-${date}`} className="mb-2 font-medium">
            {nameDay(date, today)}
          </h2>
          <AppointmentList appointments={latestFirst ? [...list].reverse() : list} />
        </section>
      ))}
    </div>
  );
}

/** "Today, June 16" or "Thursday, June 18", with the year once it isn't this one. */
function nameDay(date: LocalDate, today: LocalDate): string {
  const full = formatDay(date, date.slice(0, 4) === today.slice(0, 4) ? "long" : "full");
  const near = new Map([
    [today, "Today"],
    [addDays(today, 1), "Tomorrow"],
    [addDays(today, -1), "Yesterday"],
  ]).get(date);
  return near ? full.replace(/^\w+/, near) : full;
}
