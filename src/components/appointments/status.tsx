import { Ban, Check, CheckCheck, Clock, UserX, type LucideIcon } from "lucide-react";

import { APPOINTMENT_STATUS_LABELS } from "@/features/appointments/constants";
import { cn } from "@/lib/utils";
import type { AppointmentStatus } from "@/types";

/**
 * How each status looks everywhere it appears. The icon and the word carry
 * the meaning; the colour only helps to find it again.
 */
export const STATUS_ICONS: Record<AppointmentStatus, LucideIcon> = {
  pending: Clock,
  confirmed: Check,
  completed: CheckCheck,
  cancelled: Ban,
  "no-show": UserX,
};

export const STATUS_TONES: Record<AppointmentStatus, string> = {
  pending: "bg-amber-100 text-amber-950 dark:bg-amber-400/20 dark:text-amber-100",
  confirmed: "bg-emerald-100 text-emerald-950 dark:bg-emerald-400/20 dark:text-emerald-100",
  completed: "bg-zinc-200/70 text-zinc-800 dark:bg-zinc-400/20 dark:text-zinc-200",
  cancelled: "bg-zinc-100 text-zinc-600 dark:bg-zinc-400/10 dark:text-zinc-400",
  "no-show": "bg-red-100 text-red-950 dark:bg-red-400/20 dark:text-red-100",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const Icon = STATUS_ICONS[status];
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium whitespace-nowrap",
        STATUS_TONES[status]
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {APPOINTMENT_STATUS_LABELS[status]}
    </span>
  );
}
