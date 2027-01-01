import type { Metadata } from "next";
import { CalendarOff, CalendarPlus, ChevronLeft, ChevronRight, UserCog } from "lucide-react";

import { NewAppointmentButton } from "@/components/appointments/appointment-desk";
import { AppointmentList } from "@/components/appointments/appointment-list";
import { DateJump } from "@/components/calendar/date-jump";
import { DayGrid } from "@/components/calendar/day-grid";
import { WeekTable } from "@/components/calendar/week-table";
import { EmptyState } from "@/components/shared/empty-state";
import {
  FilterArea,
  FilterLink,
  FilterResults,
  FilterSelect,
  FilterTabs,
} from "@/components/shared/filters";
import { KeepFresh } from "@/components/shared/keep-fresh";
import { ButtonLink, buttonVariants } from "@/components/ui/button";
import { APPOINTMENT_PARAM, CALENDAR_VIEWS } from "@/features/appointments/calendar";
import { getCalendar, type Calendar } from "@/features/appointments/queries";
import { getStaff } from "@/features/staff/queries";
import { countOf, formatDay, formatDays } from "@/lib/format";
import { dateParam, hrefWith, oneOf, text, type SearchParams } from "@/lib/search-params";
import { addDays } from "@/lib/time";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const team = await getStaff();
  const view = oneOf(params.view, CALENDAR_VIEWS, "day");
  const staffId = oneOf(params.staff, team.map(({ id }) => id), null);
  const { date, today, days } = await getCalendar({
    date: dateParam(params.date),
    view,
    staffId,
    appointmentId: text(params[APPOINTMENT_PARAM]) || undefined,
  });

  // Moving around the calendar leaves an appointment that was linked to behind.
  const kept = { ...params, [APPOINTMENT_PARAM]: undefined };
  const step = view === "week" ? 7 : 1;
  const title =
    view === "week" ? formatDays(days[0].date, days[days.length - 1].date) : formatDay(date, "long");
  const working = team.filter(({ isActive }) => isActive);

  return (
    <FilterArea params={kept}>
      <KeepFresh />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
            <p role="status" className="text-sm text-muted-foreground">
              {summarise(days)}
            </p>
          </div>
          <NewAppointmentButton
            prefill={{ date: date >= today ? date : today }}
            className="max-sm:w-full"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <FilterLink
              href={hrefWith("/calendar", kept, { date: addDays(date, -step) })}
              className={buttonVariants({ variant: "outline", size: "icon" })}
            >
              <ChevronLeft />
              <span className="sr-only">Previous {view}</span>
            </FilterLink>
            <FilterLink
              href={hrefWith("/calendar", kept, { date: null })}
              className={buttonVariants({ variant: "outline" })}
            >
              Today
            </FilterLink>
            <FilterLink
              href={hrefWith("/calendar", kept, { date: addDays(date, step) })}
              className={buttonVariants({ variant: "outline", size: "icon" })}
            >
              <ChevronRight />
              <span className="sr-only">Next {view}</span>
            </FilterLink>
          </div>
          <DateJump date={date} />
          <FilterTabs
            name="view"
            label="Calendar view"
            value={view}
            options={[
              { value: "day", label: "Day" },
              { value: "week", label: "Week" },
            ]}
          />
          {working.length > 1 && (
            <FilterSelect
              name="staff"
              label="Staff member"
              anyLabel="Everyone"
              value={staffId}
              options={working.map(({ id, name }) => ({ value: id, label: name }))}
              className="lg:ml-auto"
            />
          )}
        </div>

        <FilterResults>
          {working.length === 0 && days.every(({ columns }) => columns.length === 0) ? (
            <EmptyState
              icon={UserCog}
              title="Nobody to book yet"
              description="Add the people who take appointments, and the calendar gets a column for each of them."
            >
              <ButtonLink href="/staff" className="mt-2">
                Add staff
              </ButtonLink>
            </EmptyState>
          ) : view === "week" ? (
            <Week days={days} today={today} params={kept} />
          ) : (
            <Day key={date} day={days[0]} today={today} />
          )}
        </FilterResults>
      </div>
    </FilterArea>
  );
}

function summarise(days: Calendar["days"]): string {
  const booked = days.flatMap(({ columns }) => columns.flatMap(({ placed }) => placed));
  const waiting = booked.filter(({ appointment }) => appointment.status === "pending").length;
  const cancelled = days.flatMap(({ columns }) => columns).reduce((sum, c) => sum + c.cancelled, 0);
  const closed = days.length === 1 && days[0].closed;
  return [
    closed && `Closed${closed.reason ? ` for ${closed.reason}` : ""}`,
    booked.length === 0 ? "Nothing booked" : countOf(booked.length, "appointment"),
    waiting > 0 && `${waiting} to confirm`,
    cancelled > 0 && `${cancelled} cancelled`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Everything drawn on a day, in order of time rather than by person. */
function inOrder({ columns }: Calendar["days"][number]) {
  return columns
    .flatMap(({ placed }) => placed)
    .sort((a, b) => a.startsMin - b.startsMin)
    .map(({ appointment }) => appointment);
}

function Day({ day, today }: { day: Calendar["days"][number]; today: string }) {
  const appointments = inOrder(day);
  return (
    <>
      <div className="hidden md:block">
        <DayGrid date={day.date} today={today} day={day} />
      </div>
      <div className="md:hidden">
        {appointments.length > 0 ? (
          <AppointmentList appointments={appointments} />
        ) : day.closed ? (
          <EmptyState
            icon={CalendarOff}
            title="Closed"
            description={day.closed.reason ?? "The salon is closed on this day."}
          />
        ) : (
          <EmptyState
            icon={CalendarPlus}
            title="Nothing booked"
            description={`${formatDay(day.date, "long")} is free so far.`}
          />
        )}
      </div>
    </>
  );
}

function Week({
  days,
  today,
  params,
}: {
  days: Calendar["days"];
  today: string;
  params: SearchParams;
}) {
  return (
    <>
      <div className="hidden md:block">
        <WeekTable days={days} today={today} params={params} />
      </div>
      <div className="flex flex-col gap-6 md:hidden">
        {days.map((day) => {
          const appointments = inOrder(day);
          return (
            <section key={day.date} aria-labelledby={`day-${day.date}`}>
              <h2 id={`day-${day.date}`} className="mb-2 font-medium">
                {formatDay(day.date, "long")}
                {day.date === today && (
                  <span className="font-normal text-muted-foreground"> (today)</span>
                )}
              </h2>
              {appointments.length > 0 ? (
                <AppointmentList appointments={appointments} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {day.closed ? `Closed${day.closed.reason ? ` for ${day.closed.reason}` : ""}` : "Nothing booked"}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
