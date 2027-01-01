# Plans, records and closing an account

**Nothing can be bought yet.** No payment provider is connected, SalonFlow
holds no card details, and every salon is on a free preview without limits.
This page is for whoever runs SalonFlow: what is in place, what has to be done
by hand, and what connecting payments would add.

## Plans

| Where | What it says |
| --- | --- |
| [`plans.ts`](../src/features/account/plans.ts) | What the plans are called, cost and include. The price list and Settings both read it, and it marks what isn't built yet as planned |
| `subscriptions` ([`0009`](../supabase/migrations/0009_subscriptions.sql)) | Which plan a salon is on, and how many people its team may have |

A salon can read its own row and nobody can write one through the app. The
limit is enforced by the database when somebody joins the team or comes back
to it, and holds when two are added at the same moment. A salon that is over
its limit keeps everyone it has, and can still edit them.

The limit is written on the salon's own row, not looked up by plan. A new
price list therefore never takes away what somebody already has.

To put a salon on a plan by hand, in the Supabase SQL editor:

```sql
update subscriptions
   set plan = 'starter', staff_limit = 3, started_at = now()
 where business_id = '<the salon''s id>';
```

`staff_limit = null` is as many as they like.

### What a payment provider would add

1. **Checkout and a customer portal**, hosted by the provider, so that card
   details never touch SalonFlow.
2. **A webhook** that checks the provider's signature and writes the row above
   with the secret key. It should be the only thing that does. Webhooks arrive
   twice and out of order, so store the provider's event id and time and ignore
   what is older than the row.
3. **Columns** for the provider's customer and subscription ids, the status and
   the end of the paid period, and a decision about what a salon loses when a
   payment fails. Locking an owner out of today's appointments would be the
   wrong thing to lose.
4. **Decisions**: which features each plan really holds back. Today only the
   size of the team does anything. `plans.ts` lists data export under Business,
   but it is open to everyone and should probably stay so: people are more
   willing to put their records somewhere they can get them out of.

## A salon's records

Settings → Your records gives an owner three files, made when they ask:

| File | What is in it |
| --- | --- |
| `…-customers-<date>.csv` | Name, email, phone, customer since, visits, spent, no-shows, last and next visit |
| `…-appointments-<date>.csv` | When, status, service, price, with whom, for whom, how it was booked, both notes |
| `…-everything-<date>.json` | Those two, and the salon's settings, hours, closed days, team, schedules and services |

- Row-level security decides what is in them, as it does on every page. There
  is no parameter to change, and no address that would show another salon's.
- All records are read, however many: the API answers with at most 1,000 rows
  at a time and [`readAllRows`](../src/lib/db/rows.ts) checks that none are
  missing.
- Dates and times are the salon's own, with the time zone named.
- Customers type their own names and notes on a public page, so a cell that a
  spreadsheet would run as a formula gets an apostrophe in front. So does a
  phone number that a spreadsheet would add up or strip of its first zero.
- Two things are left out: the history of who changed what on an appointment,
  and the queue of email.

## Closing a salon

1. The owner asks in Settings and types the salon's name. Online booking stops
   at once and can't be turned back on meanwhile. Everything else works as
   before, and every page says that the salon is closing.
2. For **30 days** they can change their mind with one click.
3. After that, `delete_closed_accounts()` deletes the salon, everything in it,
   the sign-ins of its people and what the sign-in service logged about them.

**Step 3 never happens by itself.** Somebody has to run it, or schedule it,
with the secret key and outside the web app:

```sql
-- Who is closing, and from when they can be deleted
select b.name, c.requested_at, c.delete_after
  from account_closures c join businesses b on b.id = c.business_id
 order by c.delete_after;

-- Deletes the ones that are due and says how many that was
select delete_closed_accounts();
```

There is no way back from the second one other than a backup. Before
scheduling it (on Supabase, `pg_cron` can run it every night), decide how long
backups are kept: a deleted salon lives on in them until they expire, and a
privacy policy has to say so.

A salon's customers have no account of their own. When one of them asks to be
forgotten, the salon deletes them under Customers; appointments they had go
with them, and so do messages waiting to be sent to them.
