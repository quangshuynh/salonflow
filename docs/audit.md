# Product and engineering audit

What SalonFlow really did before online booking was added (`f955b1d`, after
v0.1.1), what it does now, and what is still missing. "Verified" names the
automated check that would fail if the claim stopped being true.

## In one paragraph

Before, SalonFlow was a well-made dashboard in front of a good multi-tenant
schema. Two of its domains were proven to work with a real database. It had no
idea when a salon was open or who worked when, so nothing could tell a free time
from a taken one, and customers had no way in. Now a customer can book, move and
cancel on a salon's own page, the database decides whether they may, and the
owner sees it in the calendar, in the customer's history and in the reports.
What keeps it from being sold is no longer the product's core but what surrounds
it: email that really goes out, payments, more than one sign-in for each salon,
and everything on the [launch checklist](launch-checklist.md).

## Area by area

| Area | Before | Now | Verified by |
| --- | --- | --- | --- |
| Customers | Saved, proven | Search, paging and history as well | `test:db`, `test:stack`, browser |
| Appointments | Saved, proven. Times were read in the server's zone. Double bookings possible | On the salon's clock. Double bookings only on purpose. Every change recorded | `test:db`, `test:integration`, browser |
| Staff, services | Saved, not proven. Deleting a person deleted their appointments and takings | Schedules, breaks, time off, who does what. Whoever has history is retired, not deleted | `test:db`, `test:stack`, browser |
| Opening hours | A sentence in a form | Data that bookings are held to | `test:db`, `test:integration` |
| Availability | None | Worked out in the app, enforced in the database | `test:integration` compares the two |
| Calendar | One day, one list | Day by person, and week | Browser, five widths |
| Public booking | None | Complete, on phones first | Browser, `test:stack` |
| Reports | All-time figures under the label "last 28 days", at today's prices | 7, 28 or 90 days at the prices charged, against the stretch before | Unit tests, browser |
| Settings | Name and contact details | Hours, closed days, online booking, page, email, records, closing | Browser |
| Sign-up | Worked. A name typed at sign-up was lost when addresses had to be confirmed | Kept. Time zone recognised. Password reset | `test:stack`, browser |
| Plans | A price list that promised features nobody had built | Marked as planned. The database holds each salon to the size of its team. Nothing can be bought | `test:db`, `test:integration` |
| Email to customers | None, though a form said phone numbers were "used for appointment reminders" | Written, queued, and delivered to a local inbox only | `test:db`, `test:stack` |
| Export, closing an account | None | Both | `test:stack`, browser |
| Demo | Screens with made-up data; dates froze when the site was built | A whole made-up salon in which booking works, kept for each visitor | Browser |

## What is saved, and what is made up

**Saved in PostgreSQL**, with row-level security, once a Supabase project is
connected: salons and their settings, hours, closed days, staff, schedules,
breaks, time off, services, who does what, customers, appointments and their
history, the queue of email, plans, and requests to close an account.

**Kept in the browser**: the sign-in, light or dark mode, whether the sidebar is
folded, and a half-finished booking (what somebody typed about themselves, for
that tab and until it is booked).

**Made up**, and labelled so:

- The demo's salon. What a visitor books there is kept in a cookie for three
  days, in their browser only. Everything else they change is answered with a
  message that the demo doesn't save it.
- The three salons of the [local stack](local-stack.md).

**Written but not delivered**: every email to customers. Messages are recorded
as `simulated` unless a provider that delivers has taken them, and there is none.

**Not there at all**: payments, text messages, invitations and roles, several
locations, importing records.

## What the audit found

These were wrong before this work and are fixed. Most had no visible symptom.

**Money and records**
- Repricing a service rewrote past takings, because reports looked up today's
  price. The price is now kept with the appointment.
- Deleting a member of staff silently deleted their appointments, and the takings
  with them.
- Past 1,000 appointments, the API returned the first 1,000 without saying so.
  Those left out were the newest. Reads now fail loudly instead of falling short.

**Time**
- Appointment times were read in the server's time zone and shown in the
  browser's. A salon had no time zone at all.
- The demo's pages were built once, so its "today" stayed the day of the build.

**Tenant safety and sign-in**
- A failed read of somebody's profile sent them to set up a salon again.
- Sessions renewed by the proxy were lost on redirects, and the response could be
  stored by a shared cache.
- Sign-in forms sent before the page was ready would have put the password in the
  address.
- Database and sign-in errors were shown to users as they came.
- No security headers were sent.

**Saying what is true**
- The price list offered data export, permissions and several locations, called
  one plan "Most popular", and the front page timed a booking at two minutes. None
  of it had anything behind it.
- "Explore the demo" led to a sign-in page wherever a database was connected, and
  the front page had no way to sign in or sign up.

**Recovering**
- "Try again" on the error pages drew the page again without reading anything
  again.
- A mistyped address for a customer said that loading had failed, not that there
  is no such customer.

**Reading and reaching**
- Links dressed as buttons were announced as buttons in 15 places. Muted text and
  the red of destructive buttons were too faint to read for some people. Parts of
  the layout belonged to no landmark.
- Screens adapted to the window's width, not to the room left beside the sidebar,
  so tablets got layouts that were cut off.

## What a second look found

Once it was built, four reviews of the finished work went looking for what was
still wrong: one each for the database, booking, the owner's side, and accounts
with email. The fixes are separate commits with tests that fail without them.
The ones that mattered most:

- Nobody could sign out while connected to a database: opening the account menu
  crashed the page. That was there before this work too.
- A salon that had never chosen a time zone could take bookings, hours away from
  when it was open.
- Staff could confirm a request that the customer had just withdrawn.
- A booking whose answer got lost, followed by another choice, showed the first
  booking as if it were the second.
- Visits that nobody marked were missing from the takings without a word.
- At a salon with years of bookings, reading free times and booking took
  ten times as long as they had to.

Left as they are, on purpose:

- The dashboard lists the first 100 requests.
- Pressing "Book" twice as the owner is stopped by the time being taken, not by
  a token as it is for customers.
- A visit from yesterday can't be added afterwards.
- Hours that meet are joined by the app. The database refuses them instead.

## Known limitations

These are decisions or gaps, not surprises:

- **One sign-in for each salon.** There are no invitations and no roles.
- **Hours can't pass midnight.** See [scheduling.md](scheduling.md#time).
- **English, US dollars, AM and PM** only.
- **A search for a customer is in the page's address** (`/customers?q=…`), so
  that it survives a reload and can be shared. A name can therefore end up in the
  browser's history and in a host's access log.
- **Two people editing the same record**: the last one to save wins. Appointments
  are the exception: a move or a change of status is refused if somebody else
  was there first.
- **Online booking needs JavaScript.** Without it, the page says so and gives the
  salon's phone number and email address.
- **Tried in Chrome only**, on emulated phones. See the
  [launch checklist](launch-checklist.md#trying-it-for-real).
