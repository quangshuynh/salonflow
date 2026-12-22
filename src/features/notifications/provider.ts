import type { Email } from "@/features/notifications/types";

// By its place, because next.config.ts reads this too and knows no "@/".
import { localInbox } from "./local-inbox";

export type OutgoingEmail = Email & {
  /** The same on every attempt, for providers that can drop repeats. */
  id: string;
  to: string;
  from: { name: string; address: string };
  replyTo: string | null;
};

export type Delivery =
  | { ok: true; /** The provider's own name for the message. */ ref?: string }
  | {
      ok: false;
      /** Whether trying again later could help. */
      retry: boolean;
      /** A code for the record, never the provider's words: they can quote the address. */
      problem: "unreachable" | "busy" | "rejected" | "bad_address";
    };

/** Somebody who takes emails off our hands. */
export type EmailProvider = {
  name: string;
  /**
   * False for anything that keeps messages from reaching people. It decides
   * whether a message is recorded as sent or as simulated, and whether
   * customers are told to expect one.
   */
  delivers: boolean;
  send(email: OutgoingEmail): Promise<Delivery>;
};

/**
 * The provider this deployment is set up with, or null while it sends
 * nothing. There is only the local inbox so far, which delivers to nobody;
 * docs/notifications.md says what connecting a real one takes.
 */
export function emailProvider(
  env: Record<string, string | undefined> = process.env
): EmailProvider | null {
  switch (env.EMAIL_PROVIDER) {
    case undefined:
    case "":
      return null;
    case "local-inbox":
      return localInbox(env.EMAIL_LOCAL_INBOX_URL ?? "http://127.0.0.1:54524");
    default:
      throw new Error(`EMAIL_PROVIDER is "${env.EMAIL_PROVIDER}", which isn't a provider here.`);
  }
}

/** Whether customers can be told that an email is on its way. */
export function emailReachesCustomers(): boolean {
  return emailProvider()?.delivers ?? false;
}
