import { MINUTE_MS } from "@/lib/time";
import type { AppointmentStatus } from "@/types";

/**
 * An appointment as an iCalendar file (RFC 5545), which every phone and
 * desktop calendar can open.
 */

const STATUS: Partial<Record<AppointmentStatus, string>> = {
  pending: "TENTATIVE",
  cancelled: "CANCELLED",
};

function escape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
}

function stamp(instant: string | number): string {
  return new Date(instant).toISOString().replace(/[-:]|\.\d{3}/g, "");
}

/** Lines may be 75 bytes long; longer ones continue after a space. */
function fold(line: string): string {
  const pieces: string[] = [];
  let piece = "";
  let bytes = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character, "utf8");
    if (bytes + size > 74) {
      pieces.push(piece);
      piece = "";
      bytes = 0;
    }
    piece += character;
    bytes += size;
  }
  return [...pieces, piece].join("\r\n ");
}

export function calendarFile(event: {
  /** Stays the same when the appointment moves, so calendars update it. */
  uid: string;
  startsAt: string;
  endsAt: string;
  title: string;
  location: string | null;
  description: string;
  status: AppointmentStatus;
  now: number;
}): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SalonFlow//Online booking//EN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${escape(event.uid)}@salonflow`,
    `DTSTAMP:${stamp(event.now)}`,
    // Some calendars keep the first copy they were given, however old, unless
    // the next one has a higher number.
    `SEQUENCE:${Math.floor(event.now / MINUTE_MS)}`,
    `DTSTART:${stamp(event.startsAt)}`,
    `DTEND:${stamp(event.endsAt)}`,
    `SUMMARY:${escape(event.title)}`,
    ...(event.location ? [`LOCATION:${escape(event.location)}`] : []),
    `DESCRIPTION:${escape(event.description)}`,
    `STATUS:${STATUS[event.status] ?? "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${fold(line)}\r\n`).join("");
}
