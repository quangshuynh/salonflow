"use client";

import { useTimeZone } from "@/components/shared/salon-clock";
import { APPOINTMENT_STATUS_LABELS } from "@/features/appointments/constants";
import { formatDate, formatTime } from "@/lib/format";
import type { AppointmentEvent, StaffMember } from "@/types";

/** What has happened to an appointment, in sentences, latest first. */
export function HistoryList({ events, team }: { events: AppointmentEvent[]; team: StaffMember[] }) {
  const timeZone = useTimeZone();
  const nameOf = (id: string | null) => team.find((member) => member.id === id)?.name;
  const when = (at: string | null) =>
    at ? `${formatDate(at, timeZone)} at ${formatTime(at, timeZone)}` : "another time";

  function describe(event: AppointmentEvent): string {
    const by =
      event.actor === "customer"
        ? "by the customer"
        : event.actorName
          ? `by ${event.actorName}`
          : event.actor === "staff"
            ? "by the salon"
            : "";
    switch (event.kind) {
      case "booked":
        return event.actor === "customer" ? "Booked online" : `Booked ${by}`.trim();
      case "moved": {
        const time =
          event.fromStartsAt !== event.toStartsAt
            ? ` from ${when(event.fromStartsAt)} to ${when(event.toStartsAt)}`
            : "";
        const person =
          event.fromStaffId !== event.toStaffId
            ? ` to ${nameOf(event.toStaffId) ?? "someone else"}`
            : "";
        const change = time && person ? `${time}, and${person}` : time || person;
        return `Moved${change} ${by}`.trim();
      }
      case "status": {
        const label = event.toStatus && APPOINTMENT_STATUS_LABELS[event.toStatus].toLowerCase();
        return event.toStatus === "no-show"
          ? `Marked as a no-show ${by}`.trim()
          : `Marked ${label} ${by}`.trim();
      }
    }
  }

  if (events.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing recorded. This appointment was made before history was kept.
      </p>
    );
  }
  return (
    <ol className="flex flex-col gap-3">
      {[...events].reverse().map((event) => (
        <li key={event.id} className="text-sm">
          <p className="text-pretty">{describe(event)}</p>
          <p className="text-xs text-muted-foreground">{when(event.createdAt)}</p>
        </li>
      ))}
    </ol>
  );
}
