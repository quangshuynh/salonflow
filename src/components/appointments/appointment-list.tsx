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
  className?: string;
};

/**
 * Appointments as rows that open the appointment. Works at any width, so
 * the calendar on a phone, today's schedule and a customer's history all
 * look and behave the same.
 */
export function AppointmentList({
  appointments,
  by = "customer",
  className,
}: AppointmentListProps) {
  const timeZone = useTimeZone();
  const { view } = useAppointmentDesk();

  return (
    <ul className={cn("divide-y rounded-xl border", className)}>
      {appointments.map((appointment) => {
        const { id, startsAt, customer, service, staff, status, price } = appointment;
        const time = formatTime(startsAt, timeZone);
        return (
          <li key={id}>
            <button
              type="button"
              onClick={() => view(appointment)}
              className={cn(
                "grid w-full items-start gap-x-4 px-4 py-3 text-left text-sm outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:items-center",
                by === "customer"
                  ? "grid-cols-[4.25rem_1fr_auto] sm:grid-cols-[4.5rem_1fr_1.2fr_4rem_7rem]"
                  : "grid-cols-[1fr_auto] sm:grid-cols-[11rem_1fr_1fr_4rem_7rem]"
              )}
            >
              {by === "customer" ? (
                <>
                  <span className="font-medium tabular-nums">{time}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{customer.name}</span>
                    <span className="block text-muted-foreground sm:hidden">
                      {service.name} with {staff.name}
                    </span>
                  </span>
                  <span className="hidden min-w-0 truncate text-muted-foreground sm:block">
                    {service.name} with {staff.name}
                  </span>
                </>
              ) : (
                <>
                  <span className="min-w-0 tabular-nums">
                    <span className="font-medium">{formatDate(startsAt, timeZone)}</span>{" "}
                    <span className="text-muted-foreground">{time}</span>
                    <span className="block text-muted-foreground sm:hidden">
                      {service.name} with {staff.name}
                    </span>
                  </span>
                  <span className="hidden truncate sm:block">{service.name}</span>
                  <span className="hidden truncate text-muted-foreground sm:block">
                    {staff.name}
                  </span>
                </>
              )}
              <span className="hidden text-right tabular-nums sm:block">{formatMoney(price)}</span>
              <span className="flex justify-end">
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
