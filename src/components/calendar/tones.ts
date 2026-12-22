import type { AppointmentStatus } from "@/types";

/** Appointments drawn on the calendar. Requests are dashed: not settled yet. */
export const CALENDAR_TONES: Record<AppointmentStatus, string> = {
  pending:
    "border-dashed border-amber-600/60 bg-amber-100 text-amber-950 hover:bg-amber-200/80 dark:border-amber-300/60 dark:bg-amber-950 dark:text-amber-100 dark:hover:bg-amber-900",
  confirmed:
    "border-emerald-700/25 bg-emerald-100 text-emerald-950 hover:bg-emerald-200/80 dark:border-emerald-300/25 dark:bg-emerald-950 dark:text-emerald-100 dark:hover:bg-emerald-900",
  completed:
    "border-zinc-300 bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700",
  "no-show":
    "border-red-700/25 bg-red-100 text-red-950 hover:bg-red-200/80 dark:border-red-300/25 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900",
  // Never drawn: a cancelled appointment leaves its time free.
  cancelled: "border-zinc-200 bg-background text-muted-foreground dark:border-zinc-700",
};
