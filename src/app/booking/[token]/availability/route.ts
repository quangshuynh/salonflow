import type { NextRequest } from "next/server";

import { answerAvailability } from "@/features/booking/availability-response";
import { getBooking } from "@/features/booking/queries";

/** Times a booking could move to. Its own time counts as free. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  return answerAvailability(request.nextUrl.searchParams, async () => {
    const booking = await getBooking(token);
    return booking && { slug: booking.salon.slug, serviceId: booking.service.id, token };
  });
}
