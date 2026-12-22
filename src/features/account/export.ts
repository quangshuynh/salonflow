import { minutesToClock, todayIn, toZoned } from "@/lib/time";
import type { AppointmentWithRelations, Customer } from "@/types";

type Cell = string | number | null;

/** What makes a spreadsheet run a cell, wide forms included. */
const FORMULA = /^\s*[=+\-@＝＋－＠]|^[\t\r]/;
/** A number to a spreadsheet, which would drop the zero in front. */
const LEADING_ZERO = /^0\d+$/;

/**
 * Customers type their own names and notes on a public page, and spreadsheets
 * run whatever looks like a formula. An apostrophe in front makes it text. A
 * phone number needs one too, or "+1-555-010-1234" is minus 1,798.
 */
function harmless(text: string): string {
  return FORMULA.test(text) || LEADING_ZERO.test(text) ? `'${text}` : text;
}

/** Rows as a CSV file that opens properly in a spreadsheet, accents and all. */
export function toCsv(rows: Cell[][]): string {
  const cell = (value: Cell) => {
    if (value === null) return "";
    const text = typeof value === "number" ? String(value) : harmless(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  // Without the mark in front, Excel takes the file for an older encoding.
  return `\uFEFF${rows.map((row) => `${row.map(cell).join(",")}\r\n`).join("")}`;
}

export function customersCsv(customers: Customer[], timeZone: string): string {
  const date = (instant: string | null) =>
    instant && toZoned(Date.parse(instant), timeZone).date;
  return toCsv([
    [
      "Name",
      "Email",
      "Phone",
      "Customer since",
      "Completed visits",
      "Spent",
      "No-shows",
      "Last visit",
      "Next visit",
    ],
    ...customers.map((customer) => [
      customer.name,
      customer.email,
      customer.phone,
      date(customer.createdAt),
      customer.totalVisits,
      customer.totalSpent.toFixed(2),
      customer.noShows,
      date(customer.lastVisit),
      date(customer.nextVisit),
    ]),
  ]);
}

export function appointmentsCsv(
  appointments: AppointmentWithRelations[],
  timeZone: string
): string {
  return toCsv([
    [
      "Date",
      "Starts",
      "Ends",
      "Time zone",
      "Status",
      "Service",
      "Price",
      "With",
      "Customer",
      "Email",
      "Phone",
      "Booked",
      "Customer's note",
      "Team's note",
    ],
    ...appointments.map((appointment) => {
      const starts = toZoned(Date.parse(appointment.startsAt), timeZone);
      const ends = toZoned(Date.parse(appointment.endsAt), timeZone);
      return [
        starts.date,
        minutesToClock(starts.minutes),
        minutesToClock(ends.minutes),
        timeZone,
        appointment.status,
        appointment.service.name,
        appointment.price.toFixed(2),
        appointment.staff.name,
        appointment.contactName ?? appointment.customer.name,
        appointment.customer.email,
        appointment.contactPhone ?? appointment.customer.phone,
        appointment.source === "online" ? "online" : "by the salon",
        appointment.customerNote,
        appointment.staffNote,
      ];
    }),
  ]);
}

/** "harbor-vine-salon-customers-2026-06-15.csv" */
export function exportFileName(
  file: string,
  { salon, timeZone, now }: { salon: string; timeZone: string; now: number }
): string {
  const [what, extension] = file.split(".");
  const name = salon
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${name || "salon"}-${what}-${todayIn(timeZone, now)}.${extension}`;
}
