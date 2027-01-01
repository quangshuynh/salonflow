import { z } from "zod";

import { addDays, daysBetween, isLocalDate, type LocalDate } from "@/lib/time";

const minutes = z.number().int().min(0).max(1440);

/** One stretch of a weekday, in minutes after midnight on the salon's clock. */
const windowSchema = z
  .object({ weekday: z.number().int().min(0).max(6), startsMin: minutes, endsMin: minutes })
  .refine(({ startsMin, endsMin }) => startsMin < endsMin, {
    path: ["endsMin"],
    error: "The end has to be after the start",
  });

type Window = z.infer<typeof windowSchema>;

/** Time that carries straight on is one stretch, and is only stored as one. */
function joinMeeting(windows: Window[]): Window[] {
  const joined: Window[] = [];
  for (const window of [...windows].sort(
    (a, b) => a.weekday - b.weekday || a.startsMin - b.startsMin
  )) {
    const last = joined.at(-1);
    if (last?.weekday === window.weekday && last.endsMin === window.startsMin) {
      last.endsMin = window.endsMin;
    } else {
      joined.push({ ...window });
    }
  }
  return joined;
}

/** A week of them, in order. Two on the same day may meet, but not overlap. */
export const weekSchema = z
  .array(windowSchema)
  .max(70)
  .superRefine((windows, context) => {
    windows.forEach((window, index) => {
      const clash = windows.some(
        (other, otherIndex) =>
          otherIndex < index &&
          other.weekday === window.weekday &&
          other.startsMin < window.endsMin &&
          window.startsMin < other.endsMin
      );
      if (clash) {
        context.addIssue({
          code: "custom",
          path: [index, "startsMin"],
          message: "This overlaps another time on the same day",
        });
      }
    });
  })
  .transform(joinMeeting);

/** Aborts, so that nothing goes on to compare a date that isn't one. */
const date = z
  .string({ error: "Pick a date" })
  .refine(isLocalDate, { error: "Pick a date", abort: true });
const reason = z.string().trim().max(80, "Keep it to 80 characters or fewer");
const YEAR = 366;

/** How far ahead closed days and time off can start, and are listed. */
export const PLANNING_DAYS = 730;

/** A slip of the finger in the year would be saved, and never seen again. */
const withinReach =
  (today: LocalDate) =>
  (days: { startsOn: LocalDate; endsOn: LocalDate }, context: z.RefinementCtx) => {
    const refuse = (field: keyof typeof days, message: string) =>
      context.addIssue({ code: "custom", path: [field], message });
    if (days.endsOn < today) refuse("endsOn", "This day has already passed");
    if (days.startsOn > addDays(today, PLANNING_DAYS)) {
      refuse("startsOn", "Pick a day in the next two years");
    }
  };

/** `today` is the salon's own date. */
export const closureSchema = (today: LocalDate) =>
  z
    .object({ startsOn: date, endsOn: date, reason })
    .refine(({ startsOn, endsOn }) => startsOn <= endsOn, {
      path: ["endsOn"],
      error: "The last day can't be before the first",
      abort: true,
    })
    .refine(({ startsOn, endsOn }) => daysBetween(startsOn, endsOn) <= YEAR, {
      path: ["endsOn"],
      error: "Close for a year at most",
    })
    .superRefine(withinReach(today));

export type ClosureValues = z.infer<ReturnType<typeof closureSchema>>;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time");

export const timeOffSchema = (today: LocalDate) =>
  z
    .object({
      allDay: z.boolean(),
      startsOn: date,
      endsOn: date,
      /** Ignored when `allDay`. */
      startsAt: time,
      endsAt: time,
      reason,
    })
    .refine(
      ({ allDay, startsOn, endsOn, startsAt, endsAt }) =>
        allDay ? startsOn <= endsOn : `${startsOn}T${startsAt}` < `${endsOn}T${endsAt}`,
      { path: ["endsOn"], error: "The end has to be after the start", abort: true }
    )
    .refine(({ startsOn, endsOn }) => daysBetween(startsOn, endsOn) < YEAR, {
      path: ["endsOn"],
      error: "Time off can be a year at most",
    })
    .superRefine(withinReach(today));

export type TimeOffValues = z.infer<ReturnType<typeof timeOffSchema>>;
