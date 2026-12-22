# Roadmap

Where SalonFlow stands, what should come next and how to tell that it is done.
For whoever picks this up, person or not.

## Where it stands

A customer can book, move and cancel on a salon's page, and the owner can run
the salon from the calendar, with a real database behind both. Every persisted
domain is covered by tests of tenant isolation at the database, the API and the
app. Version 0.1.1 is the last release; what has been added since is not
released.

| Done | Interval |
| --- | --- |
| v0.1.0 | The whole interface, on made-up data |
| v0.1.1 | Tests and CI |
| since | Real sign-in and saving for customers and appointments, with row-level security |
| since | Online booking, scheduling, reports, plans, email queue, export and closing |

The [audit](audit.md) has the details, area by area.

## Next: ready for a pilot salon

One friendly salon using SalonFlow for real, next to whatever it uses now.
Nothing else teaches as much, and what is missing for it is short. Most of it
needs an account or a decision that only the owner can make, so start with
those.

It is done when:

1. **Email arrives.** A customer who books gets a confirmation within two
   minutes at Gmail, Outlook and iCloud, not in the spam folder, and a reminder
   a day ahead. The booking page says that an email is coming, because one is.
2. **Email that fails is noticed.** An address that bounces is marked on the
   customer and not written to again. Stopping the sender on purpose alerts
   somebody within 15 minutes.
3. **A script can't fill the calendar.** 100 booking requests from one address
   in a minute, through the app and straight to the API, leave at most 5
   bookings. A customer on another address can book meanwhile.
4. **Guessing passwords is slow.** 20 wrong ones from one address are held up,
   and nobody else is.
5. **Problems reach a person.** An error on purpose, and a booking page that
   doesn't answer, both arrive somewhere that is read.
6. **A bad day is survivable.** A backup has been restored into a second project
   and signed in to.
7. **It works on real phones.** Somebody has booked, moved and cancelled in
   Safari on an iPhone, with VoiceOver as well, and in Chrome on Android.
8. **Terms and a privacy policy** are linked from sign-up and the booking form.

Leave out: payments, text messages, anything new in the product that the salon
hasn't asked for.

## After that: a sign-in for everybody at the salon

This one needs nothing from outside and could be built first if the accounts for
the pilot take time.

Today everybody at the desk shares the owner's password. It is done when:

1. An owner invites somebody by email address, sees who has access, and takes it
   away. A sign-in that was taken away stops working at once, in a browser that
   is open too.
2. There are three roles: owner, front desk (everything but settings, plan,
   export and closing) and stylist (their own calendar and the customers in it).
3. The database's policies enforce the roles. SQL suites try every table as each
   role, and `50_access_matrix_test.sql` fails for a table that nobody decided
   about.
4. The history of an appointment names who did it.
5. Every salon that exists goes on working without doing anything.
6. The last owner can't be removed or demoted.

## Later, in no fixed order

- Payments, once there is something to sell and somebody to sell it to
  ([what it takes](accounts.md#what-a-payment-provider-would-add))
- Importing customers from another product
- Undoing a flood of made-up bookings at once
- Deposits, waiting lists, repeat appointments
- Text message reminders
- Several locations
- Other languages, currencies and 24-hour clocks
- Hours past midnight

## Picking it up

1. `npm install`, then `npm run dev` for the demo, or `npm run stack` and
   `npm run stack:dev` for a real database ([how](local-stack.md)).
2. Read [scheduling.md](scheduling.md) before touching bookings, and
   [AGENTS.md](../AGENTS.md) for how the code is meant to be written.
3. Run the checks in the [README](../README.md#checking-it). CI runs all of them.

Good to know:

- Migrations `0004` to `0011` have been applied to databases on development
  machines and in CI, and to nothing else. Once they are on a live project they
  can't be edited any more, only added to.
- Browser tests run against production builds, because bugs in navigation have
  shown up only there. Calling `router.replace()` and then `router.refresh()`
  drops both, for one.
- A new table or a new function that visitors may call has to be added to
  `50_access_matrix_test.sql`, which fails until it is.
- A read that can grow past 1,000 rows has to go through
  [`readAllRows`](../src/lib/db/rows.ts), because the API stops there without
  saying so.
- If `next dev` starts and the machine slows to a crawl, stop it and delete
  `.next/dev`. An old cache there once made it start thousands of processes.
