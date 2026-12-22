import type { NextRequest } from "next/server";

import { answerAvailability } from "@/features/booking/availability-response";

/** Times free at a salon for one service, as the booking page asks for them. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const query = request.nextUrl.searchParams;
  return answerAvailability(query, async () => {
    const serviceId = query.get("service");
    return serviceId ? { slug, serviceId } : null;
  });
}
