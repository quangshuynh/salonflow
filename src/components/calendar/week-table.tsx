"use client";

import { usePathname } from "next/navigation";

import { useAppointmentDesk } from "@/components/appointments/appointment-desk";
import { STATUS_ICONS } from "@/components/appointments/status";
import { describeDay } from "@/components/calendar/describe-day";
import { CALENDAR_TONES } from "@/components/calendar/tones";
import { FilterLink } from "@/components/shared/filters";
import type { DayColumn } from "@/features/appointments/calendar";
import { APPOINTMENT_STATUS_LABELS } from "@/features/appointments/constants";
import type { PlacedAppointment } from "@/features/appointments/helpers";
import type { Calendar } from "@/features/appointments/queries";
import { formatClockBrief, formatDay } from "@/lib/format";
import { hrefWith, type SearchParams } from "@/lib/search-params";
import type { LocalDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { StaffMember } from "@/types";

/** A week at a glance: who is in, what is booked, and how much room is left. */
export function WeekTable({
  days,
  today,
  params,
}: {
  days: Calendar["days"];
  today: LocalDate;
  params: SearchParams;
}) {
  const pathname = usePathname();
  const team = new Map<string, StaffMember>();
  for (const { columns } of days) for (const { member } of columns) team.set(member.id, member);

  return (
    <div
      role="region"
      aria-label="Week by staff member"
      tabIndex={0}
      className="@container overflow-x-auto rounded-xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <table className="w-full min-w-[60rem] table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-28 @7xl:w-36" />
          {days.map(({ date }) => (
            <col key={date} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b">
            <th scope="col" className="px-3 py-2 text-left font-medium">
              Staff
            </th>
            {days.map(({ date, closed }) => (
              <th key={date} scope="col" className="border-l p-1 text-left font-medium">
                <FilterLink
                  href={hrefWith(pathname, params, { date, view: null })}
                  aria-current={date === today ? "date" : undefined}
                  className={cn(
                    "block rounded-md px-2 py-1 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                    date === today && "bg-primary text-primary-foreground hover:bg-primary/90"
                  )}
                >
                  {formatDay(date)}
                </FilterLink>
                {closed && (
                  <span className="block px-2 pt-1 text-xs font-normal text-muted-foreground">
                    Closed{closed.reason && `: ${closed.reason}`}
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...team.values()].map((member) => (
            <tr key={member.id} className="border-b last:border-b-0">
              <th scope="row" className="px-3 py-2 text-left align-top font-medium">
                {member.name}
              </th>
              {days.map(({ date, columns, closed }) => (
                <WeekCell
                  key={date}
                  column={columns.find((column) => column.member.id === member.id)}
                  closed={closed !== null}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WeekCell({ column, closed }: { column: DayColumn | undefined; closed: boolean }) {
  if (!column) return <td className="border-l bg-zinc-500/8" />;
  const away = closed || column.workingMin <= 0;
  return (
    <td className={cn("border-l p-1 align-top", away && "bg-zinc-500/8")}>
      {column.placed.length > 0 && (
        <ul className="mb-1 flex flex-col gap-0.5">
          {column.placed.map((item) => (
            <li key={item.appointment.id}>
              <WeekItem item={item} />
            </li>
          ))}
        </ul>
      )}
      <p className="px-1 text-xs text-muted-foreground">{describeDay(column, closed)}</p>
    </td>
  );
}

function WeekItem({ item: { appointment, startsMin } }: { item: PlacedAppointment }) {
  const { view } = useAppointmentDesk();
  const { customer, service, status } = appointment;
  const Icon = STATUS_ICONS[status];
  const time = formatClockBrief(startsMin);
  return (
    <button
      type="button"
      onClick={() => view(appointment)}
      aria-label={`${time} ${customer.name}, ${service.name}, ${APPOINTMENT_STATUS_LABELS[status]}`}
      title={`${customer.name}, ${service.name}`}
      className={cn(
        // The name gets a line of its own until a day is wide enough for both.
        "grid w-full grid-cols-[1fr_auto] items-center gap-x-1 rounded-md border px-1.5 py-0.5 text-left text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring @7xl:grid-cols-[auto_1fr_auto]",
        CALENDAR_TONES[status]
      )}
    >
      <span className="tabular-nums">{time}</span>{" "}
      <span className="truncate font-semibold @max-7xl:col-span-2">{customer.name}</span>
      <Icon className="col-start-2 row-start-1 size-3 @7xl:col-start-3" />
    </button>
  );
}
