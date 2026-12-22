# Email to customers

**Nothing is sent to anyone yet.** Messages are written, queued and can be
delivered to an inbox on your own machine. No email provider is connected,
and the app says so wherever it matters. This page explains what exists and
what connecting one takes.

## Who hears about what

Only people who booked online are written to, about that booking: there they
typed their address for exactly this. Somebody whose details the salon wrote
down never agreed to it, so appointments made by staff send nothing. Which of
the two it was is set by the database, and a salon can't change it.

| Message | When |
| --- | --- |
| Request sent | Somebody books at a salon that approves bookings itself |
| You're booked | Somebody books at a salon that confirms straight away |
| Confirmed | The salon says yes, or takes a cancellation back |
| Declined | The salon turns a request down |
| Cancelled | Either side calls it off |
| Changed | It moves to another time or another person |
| Reminder | A day ahead, or as set in Settings; can be switched off |

Nothing is said about visits in the past, about how a visit turned out, or
about notes for the team.

## How it works

1. **The database decides.** A trigger on `appointments` puts a row in
   `notifications` in the same transaction as the change it is about
   ([`0008_notifications.sql`](../supabase/migrations/0008_notifications.sql)).
   A booking can't be saved without its message, or the other way round. A
   newer message replaces one that hasn't gone out.
2. **A separate process sends.** It calls `claim_notifications`, hands each
   message to a provider, and reports back with `finish_notification`
   ([`src/features/notifications`](../src/features/notifications)). Two of
   them can run at once without sending anything twice. Trouble that may pass
   is tried again after 2, 4, 8, 16 and 32 minutes and then every hour, for two
   days or until the visit. A message that was taken five times by a sender that
   never reported back has failed.
3. **The record says what really happened.** `sent` means a provider that
   delivers has taken it. A provider that delivers to nobody leaves
   `simulated`, whatever it answers.

Reminders are worked out at the moment messages are collected. Moving an
appointment or changing the lead time needs nothing put right afterwards.

### What is kept, and what isn't

- The table holds no names or addresses. They are looked up when a message
  goes out, and a deleted customer's messages go with them.
- Each email carries its own link to the booking, made when it is sent. Only
  a hash is stored, so nothing in the database can open a booking.
- A provider's own error text is never stored or logged, because it can
  repeat the address. There is a short code instead.
- The booking form is public and accepts anyone's address, so an email never
  repeats a note, and greets somebody by name only if what was typed looks
  like one. Otherwise the form would send strangers any message.
- For the same reason nobody gets more than twenty messages a day from a salon.
  What goes over that is marked `too_many` and not sent later.

## Trying it

```sh
npm run stack            # the local stack
npm run stack:dev        # the app, on port 3000
npm run stack:mail       # send what is due to the local inbox
npm run stack:mail -- --watch
```

The inbox is at http://localhost:54524. If the app runs on another port, say
so for the links: `npm run stack:mail -- --site http://localhost:3120`.

Settings shows every message with the salon's own details, in the demo too.

## Connecting a provider

This is deliberately not done: it needs an account, a domain and a decision
about cost. What it takes:

1. **An adapter** with the shape of `EmailProvider` in
   [`provider.ts`](../src/features/notifications/provider.ts), added to
   `emailProvider()`. [`local-inbox.ts`](../src/features/notifications/local-inbox.ts)
   is a complete example. Pass the message's `id` on as the provider's
   idempotency key: after a crash the same message can be handed over twice.
   Set `delivers: true`; the app then stops telling customers that no email
   is coming.
2. **Something that runs `sendDue`** every minute, outside the web app, with
   the project's secret key. That key skips row-level security, so it must
   never reach the web app or a `NEXT_PUBLIC_` variable. See
   [`local-mail.mjs`](../scripts/lib/local-mail.mjs) for how to call it.
3. **A domain** set up for sending (SPF, DKIM, DMARC), and somewhere for
   bounces and complaints to go. Nothing here handles those yet, and a
   provider will suspend an account that ignores them.
4. **`EMAIL_PROVIDER`** set for the web app as well, so that it knows.

Messages that waited for more than two days are skipped, so switching this on
doesn't release weeks of old news. They are cleared away a thousand at a time,
so for the first minutes after a long pause less than usual goes out.
