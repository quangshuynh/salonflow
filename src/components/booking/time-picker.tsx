"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCw } from "lucide-react";

import { useAvailability } from "@/components/booking/use-availability";
import { ZoneNote } from "@/components/booking/zone-note";
import { Button } from "@/components/ui/button";
import {
  dayInColumn,
  firstOpenDay,
  pageContaining,
  partsOfDay,
  PICKER_DAYS,
  pickerPages,
} from "@/features/booking/picker";
import type { BookableDay } from "@/features/booking/types";
import { countOf, formatDay, formatDays, formatTime } from "@/lib/format";
import { addDays, toZoned, type LocalDate } from "@/lib/time";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type TimePickerProps = {
  /** Where to ask for free times. */
  endpoint: string;
  /** What to ask about: the service, and the person if there is one. */
  query: Record<string, string>;
  timeZone: string;
  today: LocalDate;
  maxAdvanceDays: number;
  /** The chosen start, as an instant. */
  value: string | null;
  onChange: (startsAt: string | null) => void;
  /** Told when it turns out that this can't be booked at all any more. */
  onGone: () => void;
  /** Where to open when nothing is chosen, rather than the first free day. */
  startOn?: LocalDate;
  /** Said when a stretch has nothing: "Nothing free with Mai". */
  emptyText: string;
  /** What follows, given the chosen time if it is really still free. */
  children: (chosen: string | null) => React.ReactNode;
};

/**
 * A day, then a time on it. Both are ordinary radio groups, so arrow keys
 * move through them and a screen reader says how many there are.
 */
export function TimePicker({
  endpoint,
  query,
  timeZone,
  today,
  maxAdvanceDays,
  value,
  onChange,
  onGone,
  startOn,
  emptyText,
  children,
}: TimePickerProps) {
  const id = useId();
  const grid = useRef<HTMLDivElement>(null);
  const dates = useRef<HTMLParagraphElement>(null);
  const pages = pickerPages(today, maxAdvanceDays);
  const chosenOn = value ? toZoned(Date.parse(value), timeZone).date : (startOn ?? null);
  const [shown, setShown] = useState<LocalDate>(chosenOn ?? today);
  const [picked, setPicked] = useState<LocalDate | null>(chosenOn);
  // The pages move on with the week, on a screen that is left open.
  const from = pageContaining(pages, shown);

  const url = `${endpoint}?${new URLSearchParams({ ...query, from })}`;
  const { availability, loading, failed, gone, reload } = useAvailability(url, today);
  const tell = useEffectEvent(onGone);
  useEffect(() => {
    if (gone) tell();
  }, [gone]);
  const days = availability?.days ?? [];
  const isOpen = (date: LocalDate | null) =>
    days.some((day) => day.date === date && day.status === "open");
  // Lands on a day that has something, rather than on an empty today.
  const day = isOpen(picked) ? picked : firstOpenDay(days);
  const times = days.find(({ date }) => date === day)?.times ?? [];

  const at = pages.indexOf(from);
  const turnTo = (page: LocalDate) => {
    setShown(page);
    setPicked(null);
    onChange(null);
  };

  function pick(date: LocalDate) {
    setPicked(date);
    if (value && !days.find((other) => other.date === date)?.times.includes(value)) onChange(null);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    // Left and right already step through the days; these go a week at a time.
    event.preventDefault();
    const next = day && dayInColumn(days, day, event.key === "ArrowDown" ? 1 : -1);
    if (!next) return;
    pick(next);
    grid.current?.querySelector<HTMLInputElement>(`input[value="${next}"]`)?.focus();
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <p ref={dates} tabIndex={-1} className="font-medium outline-none" aria-live="polite">
            {formatDays(from, addDays(from, PICKER_DAYS - 1))}
          </p>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="outline"
              className="size-11"
              disabled={at <= 0}
              onClick={() => turnTo(pages[at - 1])}
            >
              <ChevronLeft />
              <span className="sr-only">Earlier dates</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="size-11"
              disabled={at >= pages.length - 1}
              onClick={() => turnTo(pages[at + 1])}
            >
              <ChevronRight />
              <span className="sr-only">Later dates</span>
            </Button>
          </div>
        </div>

        {gone ? (
          <div className="rounded-xl border px-5 py-8 text-center">
            <p className="font-medium">This can&apos;t be booked online right now</p>
            <p className="mt-1 text-sm text-muted-foreground">Contact the salon instead.</p>
          </div>
        ) : failed ? (
          <div role="alert" className="rounded-xl border px-5 py-8 text-center">
            <p className="font-medium">Couldn&apos;t load free times</p>
            <p className="mt-1 mb-4 text-sm text-muted-foreground">
              Check your connection and try again. Your choices are still here.
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 px-5"
              onClick={() => {
                // This button goes; carry on from the dates it is about.
                dates.current?.focus();
                reload();
              }}
            >
              <RotateCw data-icon="inline-start" />
              Try again
            </Button>
          </div>
        ) : (
          <>
            <div className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground" aria-hidden>
              {WEEKDAYS.map((name) => (
                <span key={name}>{name}</span>
              ))}
            </div>
            <div
              ref={grid}
              role="radiogroup"
              aria-label="Day"
              aria-busy={loading}
              onKeyDown={onKeyDown}
              className={cn(
                "grid grid-cols-7 gap-1 transition-opacity",
                loading && days.length > 0 && "pointer-events-none opacity-50"
              )}
            >
              {days.length === 0
                ? Array.from({ length: PICKER_DAYS }, (_, index) => (
                    <span
                      key={index}
                      className="h-12 rounded-lg bg-muted motion-safe:animate-pulse"
                      aria-hidden
                    />
                  ))
                : days.map((item, index) => (
                    <DayCell
                      key={item.date}
                      item={item}
                      name={`${id}-day`}
                      today={today}
                      personal={Boolean(query.staff)}
                      showMonth={index === 0 || item.date.endsWith("-01")}
                      checked={item.date === day}
                      onPick={() => pick(item.date)}
                    />
                  ))}
            </div>
          </>
        )}
        <p role="status" className="sr-only">
          {loading
            ? "Looking for free times"
            : day && `${countOf(times.length, "time")} on ${formatDay(day, "long")}`}
        </p>
      </div>

      {!failed && !gone && !loading && day === null && (
        <div className="rounded-xl border px-5 py-8 text-center">
          <p className="font-medium">{emptyText} on these dates</p>
          {availability?.nextOpening ? (
            <Button
              type="button"
              className="mt-4 h-11 px-5"
              onClick={() => {
                const next = availability.nextOpening!;
                dates.current?.focus();
                setShown(next);
                setPicked(next);
              }}
            >
              Go to {formatDay(availability.nextOpening, "long")}
            </Button>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              Nothing opens up later either. Try somebody else, or contact the salon.
            </p>
          )}
        </div>
      )}

      {!failed && day && (
        <fieldset
          disabled={loading}
          className={cn("transition-opacity", loading && "opacity-50")}
        >
          <legend className="mb-3 font-medium">{formatDay(day, "long")}</legend>
          <div className="flex flex-col gap-5">
            {partsOfDay(times, timeZone).map((part) => (
              <div key={part.name} role="group" aria-label={part.name}>
                <p className="mb-2 text-sm text-muted-foreground" aria-hidden>
                  {part.name}
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {part.times.map((time) => (
                    <label
                      key={time}
                      className="flex h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-medium tabular-nums transition-colors select-none hover:border-primary-text has-checked:border-primary-text has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                    >
                      <input
                        type="radio"
                        name={`${id}-time`}
                        value={time}
                        checked={time === value}
                        onChange={() => onChange(time)}
                        className="sr-only"
                      />
                      {formatTime(time, timeZone)}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <ZoneNote
            timeZone={timeZone}
            at={times[0]}
            className="mt-4 text-sm text-muted-foreground"
          />
        </fieldset>
      )}
      {children(!loading && !failed && value && times.includes(value) ? value : null)}
    </div>
  );
}

/** Why a day has nothing to pick. It may be about one person or everybody. */
function whyNot({ status, reason }: BookableDay, personal: boolean): string {
  if (status === "out-of-range") return "can't be booked online";
  if (status === "full") return "no times left";
  if (reason) return `closed (${reason})`;
  return personal ? "not working" : "closed";
}

function DayCell({
  item,
  name,
  today,
  personal,
  showMonth,
  checked,
  onPick,
}: {
  item: BookableDay;
  name: string;
  today: LocalDate;
  /** Whether these are the days of one person, rather than the salon's. */
  personal: boolean;
  showMonth: boolean;
  checked: boolean;
  onPick: () => void;
}) {
  const { date, status, times } = item;
  const open = status === "open";
  const state = open ? countOf(times.length, "time") : whyNot(item, personal);
  const [, month, number] = formatDay(date).split(/,? /);
  return (
    <label
      title={open ? undefined : state.replace(/^./, (letter) => letter.toUpperCase())}
      className={cn(
        "relative flex h-12 flex-col items-center justify-center rounded-lg text-base leading-tight tabular-nums select-none",
        open
          ? "cursor-pointer bg-primary/10 font-medium transition-colors hover:bg-primary/20 has-checked:bg-primary has-checked:text-primary-foreground has-checked:ring-1 has-checked:ring-primary-text has-focus-visible:ring-3 has-focus-visible:ring-ring/50 dark:bg-primary/35 dark:hover:bg-primary/60 dark:has-checked:bg-primary"
          : "text-muted-foreground/70",
        status === "full" && "line-through"
      )}
    >
      <input
        type="radio"
        name={name}
        value={date}
        checked={checked}
        disabled={!open}
        onChange={onPick}
        className="sr-only"
        aria-label={`${formatDay(date, "long")}${date === today ? ", today" : ""}, ${state}`}
      />
      <span aria-hidden>{number}</span>
      {(showMonth || date === today) && (
        <span aria-hidden className="text-[11px] font-normal">
          {date === today ? "Today" : month}
        </span>
      )}
    </label>
  );
}
