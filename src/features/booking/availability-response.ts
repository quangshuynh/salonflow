import "server-only";

import { PICKER_DAYS } from "@/features/booking/picker";
import { getAvailability, type AvailabilityRequest } from "@/features/booking/queries";
import { logFailure } from "@/lib/log";
import { availabilityQuerySchema } from "@/lib/validations/booking";

/** Free times go out of date in seconds. */
const NO_STORE = { "Cache-Control": "no-store" };

function answer(body: object, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/**
 * One page of the calendar as JSON. `find` says which salon and service the
 * question is about, or null when there is no such thing.
 */
export async function answerAvailability(
  query: URLSearchParams,
  find: () => Promise<Pick<AvailabilityRequest, "slug" | "serviceId" | "token"> | null>
): Promise<Response> {
  const parsed = availabilityQuerySchema.safeParse({
    staff: query.get("staff") ?? undefined,
    from: query.get("from") ?? "",
  });
  if (!parsed.success) return answer({ error: "invalid_request" }, 400);

  try {
    const subject = await find();
    const availability =
      subject &&
      (await getAvailability({
        ...subject,
        staffId: parsed.data.staff ?? null,
        from: parsed.data.from,
        days: PICKER_DAYS,
      }));
    return availability ? answer(availability) : answer({ error: "not_found" }, 404);
  } catch (error) {
    logFailure("booking", "availability", error);
    return answer({ error: "unavailable" }, 503);
  }
}
