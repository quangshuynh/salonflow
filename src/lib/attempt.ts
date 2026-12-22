import { unstable_rethrow } from "next/navigation";

export const UNREACHABLE =
  "Couldn't reach SalonFlow. Check your connection, or reload the page if you've been away a while.";

/**
 * Waits for a server action. A request that never arrived, or whose session
 * had ended, comes back as an error to show like any other, so a form keeps
 * what was typed into it instead of taking the page down.
 */
export async function attempt<Result extends { error?: string }>(
  action: Promise<Result>
): Promise<Result> {
  try {
    return await action;
  } catch (error) {
    // A redirect also arrives this way, and is how some actions finish.
    unstable_rethrow(error);
    return { error: UNREACHABLE } as Result;
  }
}
