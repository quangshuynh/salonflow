import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";

import { calendarFile } from "@/features/booking/calendar-file";
import { getBooking } from "@/features/booking/queries";
import { getNow } from "@/features/settings/queries";
import { sentence } from "@/lib/format";
import { logFailure } from "@/lib/log";

/** The appointment as a file any phone or desktop calendar can open. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  let booking;
  try {
    booking = await getBooking(token);
  } catch (error) {
    logFailure("booking", "calendar", error);
    return new Response("Couldn't load this appointment. Try again in a moment.", { status: 503 });
  }
  if (!booking) return new Response("This appointment can't be found.", { status: 404 });

  const { salon, service, staff, startsAt, endsAt, status } = booking;
  const contact = [salon.phone, salon.email].filter(Boolean).join(" or ");
  const file = calendarFile({
    // Follows the booking when it moves. Not the token itself, which would
    // open the booking for anyone the calendar is shared with.
    uid: createHash("sha256").update(`calendar:${token}`).digest("hex").slice(0, 32),
    startsAt,
    endsAt,
    title: `${service.name} at ${salon.name}`,
    location: salon.address,
    description: `${sentence(`With ${staff.name}`)}${contact ? ` To reach ${salon.name}: ${contact}` : ""}`,
    status,
    now: await getNow(),
  });
  return new Response(file, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="appointment.ics"',
      "Cache-Control": "no-store",
    },
  });
}
