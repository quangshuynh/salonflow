/**
 * Sends the email the local database has queued to the local inbox.
 *
 * This is the one script with the key that skips row-level security, because
 * whoever sends email has to see every salon's queue. It is the local
 * stack's key and opens nothing else.
 */

import "./app-code.mjs";

import { connect } from "./local-stack.mjs";

const { localInbox } = await import("../../src/features/notifications/local-inbox.ts");
const { notificationQueue } = await import("../../src/features/notifications/queue.ts");
const { sendDue } = await import("../../src/features/notifications/send.ts");

/** `siteUrl` is where the app runs, for the links in the emails. */
export function sendLocalMail({ url, secretKey, mailbox }, siteUrl) {
  return sendDue({
    queue: notificationQueue(connect({ url, key: secretKey })),
    provider: localInbox(mailbox),
    siteUrl,
    from: "bookings@salonflow.example",
  });
}
