import type { SupabaseClient } from "@supabase/supabase-js";

import { mapBooking, type BookingRow } from "@/features/booking/mappers";
import type { NotificationQueue } from "@/features/notifications/send";
import type { NotificationKind } from "@/features/notifications/types";

type ClaimedRow = {
  id: string;
  kind: NotificationKind;
  email: string;
  token: string;
  details: BookingRow;
};

/**
 * The queue in the database (migration 0008). `client` has to hold the
 * project's secret key: these functions refuse everybody else, salons
 * included. That key skips row-level security, so it belongs to the process
 * that sends and never to the web app.
 */
export function notificationQueue(client: SupabaseClient): NotificationQueue {
  return {
    async claim(limit) {
      const { data, error } = await client.rpc("claim_notifications", { p_limit: limit });
      if (error) throw error;
      return (data as ClaimedRow[]).map(({ id, kind, email, token, details }) => ({
        id,
        kind,
        email,
        token,
        booking: mapBooking(details),
      }));
    },
    async finish(id, { status, provider, ref, problem }) {
      const { error } = await client.rpc("finish_notification", {
        p_id: id,
        p_outcome: status,
        p_provider: provider,
        p_ref: ref ?? null,
        p_problem: problem ?? null,
      });
      if (error) throw error;
    },
  };
}
