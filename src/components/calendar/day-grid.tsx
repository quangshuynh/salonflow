"use client";

import { useEffect, useRef, useState } from "react";

import { useAppointmentDesk } from "@/components/appointments/appointment-desk";
import { STATUS_ICONS } from "@/components/appointments/status";
import { describeDay } from "@/components/calendar/describe-day";
import { CALENDAR_TONES } from "@/components/calendar/tones";
import { useNow, useTimeZone } from "@/components/shared/salon-clock";
import type { CalendarDay, DayColumn } from "@/features/appointments/calendar";
import { APPOINTMENT_STATUS_LABELS } from "@/features/appointments/constants";
import type { DaySpan, PlacedAppointment } from "@/features/appointments/helpers";
import {
  formatClock,
  formatClockBrief,
  formatDay,
  formatTimeRange,
} from "@/lib/format";
import { minutesToClock, toZoned, type LocalDate } from "@/lib/time";
import { cn } from "@/lib/utils";

const HOUR_PX = 76;
/** Clicking an empty spot starts an appointment on the nearest quarter hour. */
const SNAP_MIN = 15;
const SHORTEST_BLOCK_PX = 22;

/** Hour lines, with a fainter one at each half. */
const LINES = {
  backgroundImage:
    "linear-gradient(to bottom, var(--border) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, var(--border) 50%, transparent) 1px, transparent 1px)",
  backgroundSize: `100% ${HOUR_PX}px`,
  backgroundPosition: `0 0, 0 ${HOUR_PX / 2}px`,
};
const HATCH = {
  backgroundImage:
    "repeating-linear-gradient(135deg, transparent 0 5px, color-mix(in oklab, var(--foreground) 9%, transparent) 5px 6px)",
};

/** A day with a column for each person, for screens wide enough to hold it. */
export function DayGrid({
  date,
  today,
  day: { hours, closed, columns },
}: {
  date: LocalDate;
  today: LocalDate;
  day: CalendarDay;
}) {
  const timeZone = useTimeZone();
  const clock = toZoned(useNow(), timeZone);
  const scroller = useRef<HTMLDivElement>(null);

  const firstMin = hours.from * 60;
  const lastMin = hours.to * 60;
  const toPx = (minutes: number) => ((minutes - firstMin) / 60) * HOUR_PX;
  const height = toPx(lastMin);
  const nowPx =
    clock.date === date && clock.minutes >= firstMin && clock.minutes <= lastMin
      ? toPx(clock.minutes)
      : null;

  // Start where the day is, not at opening time, when it is under way.
  const startAt = useRef(nowPx);
  useEffect(() => {
    if (startAt.current !== null) {
      scroller.current?.scrollTo({ top: startAt.current - HOUR_PX * 1.5 });
    }
  }, []);

  return (
    <div
      ref={scroller}
      role="region"
      aria-label={`${formatDay(date, "long")}, by staff member`}
      tabIndex={0}
      className="max-h-[calc(100dvh-13rem)] min-h-96 overflow-auto overscroll-x-contain rounded-xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div
        className="grid min-w-fit"
        style={{ gridTemplateColumns: `4rem repeat(${columns.length}, minmax(10rem, 1fr))` }}
      >
        <div className="sticky top-0 left-0 z-30 border-b bg-background" />
        {columns.map((column) => (
          <ColumnHeading key={column.member.id} column={column} closed={closed !== null} />
        ))}

        <div className="sticky left-0 z-20 bg-background" style={{ height }} aria-hidden>
          {Array.from({ length: hours.to - hours.from }, (_, index) => (
            <span
              key={index}
              className={cn(
                "absolute right-2 text-xs text-muted-foreground tabular-nums",
                index === 0 ? "translate-y-0.5" : "-translate-y-1/2",
                // The time now is written over it.
                nowPx !== null && Math.abs(index * HOUR_PX - nowPx) < 16 && "invisible"
              )}
              style={{ top: index * HOUR_PX }}
            >
              {formatClockBrief((hours.from + index) * 60)}
            </span>
          ))}
          {nowPx !== null && (
            <span
              className="absolute right-0 rounded-l-md bg-destructive px-1.5 py-0.5 text-[11px] leading-none font-medium text-white tabular-nums dark:text-zinc-950"
              // Kept clear of the headings at the very start of the day.
              style={{ top: Math.max(nowPx, 9), transform: "translateY(-50%)" }}
            >
              {formatClock(clock.minutes).slice(0, -3)}
            </span>
          )}
        </div>
        {columns.map((column) => (
          <Column
            key={column.member.id}
            column={column}
            date={date}
            bookable={date >= today && column.member.isActive}
            firstMin={firstMin}
            lastMin={lastMin}
            toPx={toPx}
            nowPx={nowPx}
          />
        ))}
      </div>
    </div>
  );
}

function ColumnHeading({ column, closed }: { column: DayColumn; closed: boolean }) {
  const { member, hours } = column;
  return (
    <div className="sticky top-0 z-20 flex flex-col border-b border-l bg-background px-3 py-2">
      <h2 className="truncate font-medium">{member.name}</h2>
      <p className="text-xs text-muted-foreground tabular-nums">
        {!closed && hours.length > 0 && (
          <span className="block truncate">
            {hours
              .map((span) => `${formatClockBrief(span.startsMin)} – ${formatClockBrief(span.endsMin)}`)
              .join(", ")}
          </span>
        )}
        <span className="block truncate">{describeDay(column, closed)}</span>
      </p>
    </div>
  );
}

function Column({
  column: { member, off, away, placed },
  date,
  bookable,
  firstMin,
  lastMin,
  toPx,
  nowPx,
}: {
  column: DayColumn;
  date: LocalDate;
  bookable: boolean;
  firstMin: number;
  lastMin: number;
  toPx: (minutes: number) => number;
  nowPx: number | null;
}) {
  const { book } = useAppointmentDesk();
  const [pointed, setPointed] = useState<number | null>(null);

  /** The quarter hour under the pointer, unless it is over an appointment. */
  function minuteAt(event: React.MouseEvent<HTMLDivElement>): number | null {
    if (event.target !== event.currentTarget) return null;
    const { top, height } = event.currentTarget.getBoundingClientRect();
    const minute = firstMin + ((event.clientY - top) / height) * (lastMin - firstMin);
    return Math.min(Math.floor(minute / SNAP_MIN) * SNAP_MIN, lastMin - SNAP_MIN);
  }
  const within = ({ startsMin, endsMin }: DaySpan) => {
    const top = Math.max(startsMin, firstMin);
    return { top: toPx(top), height: toPx(Math.min(endsMin, lastMin)) - toPx(top) };
  };
  const visible = ({ startsMin, endsMin }: DaySpan) => startsMin < lastMin && endsMin > firstMin;

  return (
    <div
      className="relative border-l"
      style={{ height: toPx(lastMin), ...LINES }}
      // A shortcut for a mouse or a finger; the button above does the same.
      onClick={(event) => {
        const minute = minuteAt(event);
        if (bookable && minute !== null) {
          book({ staffId: member.id, date, time: minutesToClock(minute) });
        }
      }}
      onMouseMove={(event) => bookable && setPointed(minuteAt(event))}
      onMouseLeave={() => setPointed(null)}
    >
      {off.filter(visible).map((span) => (
        <div
          key={span.startsMin}
          className="pointer-events-none absolute inset-x-0 bg-zinc-500/8"
          style={within(span)}
        />
      ))}
      {away.filter(visible).map((span) => (
        <div
          key={`${span.label}-${span.startsMin}`}
          className="pointer-events-none absolute inset-x-0 overflow-hidden bg-zinc-500/8 px-2 py-1 text-xs text-muted-foreground"
          style={{ ...within(span), ...HATCH }}
        >
          {span.label}
        </div>
      ))}
      {pointed !== null && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-1 rounded-md border border-dashed border-primary-text bg-background/80 px-1.5 text-xs leading-[1.0625rem] font-medium text-primary-text"
          style={{ top: toPx(pointed), height: toPx(firstMin + SNAP_MIN) }}
        >
          {formatClock(pointed)}
        </div>
      )}
      {placed.map((item) => (
        <Block key={item.appointment.id} item={item} {...within(item)} />
      ))}
      {nowPx !== null && (
        <div
          className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-destructive"
          style={{ top: nowPx - 1 }}
        />
      )}
    </div>
  );
}

function Block({
  item: { appointment, lane, lanes },
  top,
  height,
}: {
  item: PlacedAppointment;
  top: number;
  height: number;
}) {
  const timeZone = useTimeZone();
  const { view } = useAppointmentDesk();
  const { customer, service, status, startsAt, endsAt } = appointment;
  const Icon = STATUS_ICONS[status];
  const times = formatTimeRange(startsAt, endsAt, timeZone);
  const drawn = Math.max(height - 2, SHORTEST_BLOCK_PX);
  const lines = drawn >= 58 ? 3 : drawn >= 38 ? 2 : 1;

  return (
    <button
      type="button"
      onClick={() => view(appointment)}
      title={`${customer.name}, ${service.name}, ${times}`}
      className={cn(
        "absolute flex flex-col overflow-hidden rounded-md border px-2 text-left text-xs leading-4 outline-none focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-ring",
        lines === 1 ? "justify-center" : "py-1",
        CALENDAR_TONES[status]
      )}
      style={{
        top: top + 1,
        height: drawn,
        left: `calc(${(lane / lanes) * 100}% + 3px)`,
        width: `calc(${100 / lanes}% - 6px)`,
      }}
    >
      {/* All of it, in one go; how much can be seen depends on the length. */}
      <span className="sr-only">
        {customer.name}, {service.name}, {times}, {APPOINTMENT_STATUS_LABELS[status]}
      </span>
      <span className="flex w-full items-center gap-1" aria-hidden>
        <span className="min-w-0 flex-1 truncate">
          <span className="font-semibold">{customer.name}</span>
          {lines === 1 && ` ${service.name}`}
        </span>
        <Icon className="size-3 shrink-0" />
      </span>
      {lines > 1 && (
        <span className="w-full truncate" aria-hidden>
          {service.name}
        </span>
      )}
      {lines > 2 && (
        <span className="w-full truncate tabular-nums opacity-80" aria-hidden>
          {times}
        </span>
      )}
    </button>
  );
}
