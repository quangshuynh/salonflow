"use client";

import { useEffect, useState } from "react";

import { FormField } from "@/components/shared/form-field";
import { useNow, useTimeZone } from "@/components/shared/salon-clock";
import { SelectField, type SelectOptions } from "@/components/shared/select-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getFreeTimes, type FreeTimes } from "@/features/appointments/actions";
import type { BookingOptions } from "@/features/appointments/options";
import { attempt } from "@/lib/attempt";
import { formatClock, formatDay } from "@/lib/format";
import { isLocalDate, minutesToClock, todayIn, toZoned } from "@/lib/time";
import { cn } from "@/lib/utils";

export type TimeChoice = { staffId: string; date: string; time: string };

type TimeFieldsProps = {
  value: TimeChoice;
  onChange: (change: Partial<TimeChoice>) => void;
  errors: { [Field in keyof TimeChoice]?: { message?: string } };
  serviceId: string;
  options: BookingOptions;
  /** The appointment being moved, if it is one. */
  moving?: string;
  /** Kept in the list even if they have since left. */
  keepStaffId?: string;
};

/** Who, which day and when: shared by booking an appointment and moving one. */
export function TimeFields({
  value,
  onChange,
  errors,
  serviceId,
  options: { team, performs },
  moving,
  keepStaffId,
}: TimeFieldsProps) {
  const timeZone = useTimeZone();
  const today = todayIn(timeZone, useNow());

  const members = team.filter(({ id, isActive }) => isActive || id === keepStaffId);
  const does = members.filter(({ id }) => !serviceId || performs[id]?.includes(serviceId));
  const others = members.filter((member) => !does.includes(member));
  const toOption = ({ id, name }: { id: string; name: string }) => ({ value: id, label: name });
  const staffOptions: SelectOptions =
    others.length > 0 && does.length > 0
      ? [
          { label: "Performs this service", options: does.map(toOption) },
          { label: "Others", options: others.map(toOption) },
        ]
      : members.map(toOption);

  return (
    <>
      <FormField label="With" error={errors.staffId}>
        {(control) => (
          <SelectField
            {...control}
            required
            placeholder="Select a staff member"
            options={staffOptions}
            value={value.staffId}
            onChange={(staffId) => onChange({ staffId })}
          />
        )}
      </FormField>
      <div className="grid gap-4 min-[22rem]:grid-cols-2">
        <FormField label="Date" error={errors.date}>
          {(control) => (
            <Input
              {...control}
              type="date"
              required
              min={today}
              value={value.date}
              onChange={(event) => onChange({ date: event.target.value })}
            />
          )}
        </FormField>
        <FormField label="Time" error={errors.time}>
          {(control) => (
            <Input
              {...control}
              type="time"
              required
              step={300}
              value={value.time}
              onChange={(event) => onChange({ time: event.target.value })}
            />
          )}
        </FormField>
      </div>
      {serviceId && isLocalDate(value.date) && value.date >= today && (
        <FreeTimeList
          serviceId={serviceId}
          value={value}
          moving={moving}
          onChange={onChange}
        />
      )}
    </>
  );
}

type Question = { serviceId: string; staffId: string; date: string };
type Answer = { about: Question; free: FreeTimes };

/**
 * What is known so far. An answer about anybody says who is free at each time,
 * so it does for one of them as well: picking a time picks somebody to do it,
 * and the button just pressed must not go away until there's a better answer.
 */
function knownAbout({ serviceId, staffId, date }: Question, answer: Answer | null) {
  if (answer?.about.serviceId !== serviceId || answer.about.date !== date) return null;
  if (answer.about.staffId === staffId) return answer.free;
  if (answer.about.staffId) return null;
  const times = answer.free.times?.filter(({ staffIds }) => staffIds.includes(staffId));
  return times?.length ? { ...answer.free, times } : null;
}

function FreeTimeList({
  serviceId,
  value: { staffId, date, time },
  moving,
  onChange,
}: {
  serviceId: string;
  value: TimeChoice;
  moving?: string;
  onChange: (change: Partial<TimeChoice>) => void;
}) {
  const timeZone = useTimeZone();
  const [latest, setLatest] = useState<Answer | null>(null);
  const answer = knownAbout({ serviceId, staffId, date }, latest);

  useEffect(() => {
    let current = true;
    void attempt(getFreeTimes({ serviceId, staffId: staffId || null, date, moving })).then(
      (free) => current && setLatest({ about: { serviceId, staffId, date }, free })
    );
    return () => {
      current = false;
    };
  }, [serviceId, staffId, date, moving]);

  if (!answer) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">Looking up free times</span>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }
  if (answer.error) return <p className="text-sm text-muted-foreground">{answer.error}</p>;

  const day = formatDay(date, "long");
  if (!answer.times?.length) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Nothing free on {day}.{" "}
        {answer.nextDay && (
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 align-baseline"
            onClick={() => onChange({ date: answer.nextDay! })}
          >
            Next opening is {formatDay(answer.nextDay, "long")}
          </Button>
        )}
      </p>
    );
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Free on {day}</legend>
      <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto p-0.5">
        {answer.times.map(({ startsAt, staffIds }) => {
          const { minutes } = toZoned(Date.parse(startsAt), timeZone);
          const clock = minutesToClock(minutes);
          return (
            <button
              key={startsAt}
              type="button"
              aria-pressed={clock === time}
              onClick={() => onChange({ time: clock, staffId: staffId || staffIds[0] })}
              className={cn(
                "h-7 rounded-md border px-2 text-xs font-medium tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                clock === time &&
                  "border-primary bg-primary text-primary-foreground hover:bg-primary"
              )}
            >
              {formatClock(minutes)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
