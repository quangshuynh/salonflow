import type { DayColumn } from "@/features/appointments/calendar";
import { formatDuration } from "@/lib/format";

/** How much of somebody's day is left, or why there isn't any. */
export function describeDay(
  { member, hours, workingMin, bookedMin }: DayColumn,
  closed: boolean
): string {
  if (!member.isActive) return "No longer works here";
  if (closed) return "Closed";
  if (hours.length === 0) return "Not working";
  if (workingMin <= 0) return "Off";
  const free = Math.max(0, workingMin - bookedMin);
  return free === 0 ? "Fully booked" : `${formatDuration(free)} free`;
}
