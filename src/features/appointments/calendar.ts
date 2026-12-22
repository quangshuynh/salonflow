import {
  offHours,
  placeOnDay,
  spanOnDay,
  visibleHours,
  type DaySpan,
  type PlacedAppointment,
} from "@/features/appointments/helpers";
import { workingTime } from "@/features/scheduling/availability";
import type { SalonSchedule, TeamSchedule } from "@/features/scheduling/types";
import { addDays, MINUTE_MS, weekdayOf, type LocalDate } from "@/lib/time";
import type { AppointmentWithRelations, StaffMember } from "@/types";

/** What the calendar draws, worked out apart from how it is drawn. */

export const CALENDAR_VIEWS = ["day", "week"] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];

/** In an address: open the panel for this appointment. */
export const APPOINTMENT_PARAM = "appointment";

/** Opens the calendar on the day of an appointment, with it in view. */
export function appointmentHref(id: string): string {
  return `/calendar?${APPOINTMENT_PARAM}=${encodeURIComponent(id)}`;
}

export type DayColumn = {
  member: StaffMember;
  /** The hours they work that day, before breaks and leave. */
  hours: DaySpan[];
  /** Everything outside them. */
  off: DaySpan[];
  /** Breaks and leave, with what to call them. */
  away: (DaySpan & { label: string })[];
  placed: PlacedAppointment[];
  /** Not drawn, since the time is free again. */
  cancelled: number;
  bookedMin: number;
  workingMin: number;
};

export type CalendarDay = {
  /** The whole hours worth showing. */
  hours: { from: number; to: number };
  closed: { reason: string | null } | null;
  columns: DayColumn[];
};

/** The dates a view covers. Weeks run from Monday. */
export function calendarRange(
  date: LocalDate,
  view: CalendarView
): { from: LocalDate; days: number } {
  if (view === "day") return { from: date, days: 1 };
  return { from: addDays(date, -((weekdayOf(date) + 6) % 7)), days: 7 };
}

const NO_SCHEDULE: Omit<TeamSchedule, "staffId"> = { hours: [], breaks: [], timeOff: [] };
const WHOLE_DAY: DaySpan = { startsMin: 0, endsMin: 1440 };

/** One day of the salon, a column for each person. */
export function dayColumns({
  date,
  timeZone,
  team,
  schedule,
  appointments,
}: {
  date: LocalDate;
  timeZone: string;
  team: StaffMember[];
  schedule: SalonSchedule;
  appointments: AppointmentWithRelations[];
}): CalendarDay {
  const weekday = weekdayOf(date);
  const onDate = (windows: { weekday: number }[]) =>
    (windows as (DaySpan & { weekday: number })[])
      .filter((window) => window.weekday === weekday)
      .map(({ startsMin, endsMin }) => ({ startsMin, endsMin }));

  const closure = schedule.closures.find(
    ({ startsOn, endsOn }) => startsOn <= date && date <= endsOn
  );
  const booked = placeOnDay(appointments, date, timeZone);

  const columns = team
    .filter(
      ({ id, isActive }) => isActive || booked.some(({ appointment }) => appointment.staffId === id)
    )
    .map((member): DayColumn => {
      const own = schedule.team.find(({ staffId }) => staffId === member.id) ?? NO_SCHEDULE;
      const theirs = appointments.filter(({ staffId }) => staffId === member.id);
      const placed = placeOnDay(
        theirs.filter(({ status }) => status !== "cancelled"),
        date,
        timeZone
      );
      const hours = closure ? [] : onDate(own.hours);
      const leave = own.timeOff.flatMap(({ startsAt, endsAt, reason }) => {
        const span = spanOnDay(
          { startsAt: Date.parse(startsAt), endsAt: Date.parse(endsAt) },
          date,
          timeZone
        );
        return span ? [{ ...span, label: reason ? `Off (${reason})` : "Off" }] : [];
      });
      const breaks = onDate(own.breaks).map((span) => ({ ...span, label: "Break" }));

      return {
        member,
        hours,
        off: offHours(hours, WHOLE_DAY.startsMin, WHOLE_DAY.endsMin),
        // On a closed day there is nothing to take a break from.
        away: closure || hours.length === 0 ? [] : [...breaks, ...leave],
        placed,
        cancelled: placeOnDay(theirs, date, timeZone).length - placed.length,
        bookedMin: placed
          .filter(({ appointment }) => appointment.status !== "no-show")
          .reduce((sum, { startsMin, endsMin }) => sum + endsMin - startsMin, 0),
        workingMin: workingTime({
          staff: {
            staffId: member.id,
            hours: own.hours,
            breaks: own.breaks,
            timeOff: own.timeOff.map(({ startsAt, endsAt }) => ({
              startsAt: Date.parse(startsAt),
              endsAt: Date.parse(endsAt),
            })),
          },
          closures: schedule.closures,
          date,
          timeZone,
        }).reduce((sum, { startsAt, endsAt }) => sum + (endsAt - startsAt) / MINUTE_MS, 0),
      };
    });

  return {
    hours: visibleHours(
      [...onDate(schedule.hours), ...columns.flatMap(({ hours }) => hours)],
      columns.flatMap(({ placed }) => placed)
    ),
    closed: closure ? { reason: closure.reason } : null,
    columns,
  };
}
