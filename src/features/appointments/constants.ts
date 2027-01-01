import type { AppointmentStatus } from "@/types";

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  "no-show": "No-show",
};

/** Display order for status filters. */
export const APPOINTMENT_STATUSES = Object.keys(
  APPOINTMENT_STATUS_LABELS
) as AppointmentStatus[];

/**
 * Which statuses staff may set from the current one; the database enforces
 * the same (migration 0005). A finished appointment can only be put back to
 * confirmed, so a mistake can be corrected and the correction shows in its
 * history, but it can't slide from one outcome to another.
 */
export const APPOINTMENT_STATUS_TRANSITIONS: Record<
  AppointmentStatus,
  AppointmentStatus[]
> = {
  pending: ["confirmed", "completed", "cancelled", "no-show"],
  confirmed: ["completed", "cancelled", "no-show"],
  completed: ["confirmed"],
  cancelled: ["confirmed"],
  "no-show": ["confirmed"],
};

/** Outcomes that make no sense before the day of the appointment. */
export const OUTCOMES: AppointmentStatus[] = ["completed", "no-show"];

export function isOpenStatus(status: AppointmentStatus): boolean {
  return status === "pending" || status === "confirmed";
}

/** No visit takes longer than this, the time kept free around it included. */
export const LONGEST_VISIT_MS = 12 * 60 * 60 * 1000;
