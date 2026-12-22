import { getSalonPage } from "@/features/booking/queries";
import { logFailure } from "@/lib/log";

/**
 * Whether the app can reach its data right now. Open pages ask this before
 * they fetch themselves again, and whatever watches over the site can too.
 */
export async function GET() {
  const answer = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  try {
    // No salon can have this address, so it is the shortest way there and back.
    await getSalonPage("-");
    return answer(204);
  } catch (error) {
    logFailure("up", "reach the database", error);
    return answer(503);
  }
}
