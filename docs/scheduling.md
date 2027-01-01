# Scheduling and online booking

How SalonFlow decides when an appointment can be, and what a customer without
an account can do. Read this before changing availability, `appointments` or
any function that `anon` may call.

## One set of rules, applied twice

| | Decides | Where |
| --- | --- | --- |
| The app | which times to **offer** | [`availability.ts`](../src/features/scheduling/availability.ts) |
| The database | which bookings to **accept** | [`0007_public_booking.sql`](../supabase/migrations/0007_public_booking.sql), and the constraints in [`0005`](../supabase/migrations/0005_appointment_integrity.sql) |

The database has the last word. The app's answer may be a moment old, and
anybody can call the API without the app. The two are written in different
languages against different time zone libraries, so
[`availability-parity.test.ts`](../tests/integration/availability-parity.test.ts)
asks both about every quarter of an hour, for a week around each clock change
of the coming year in five zones, and expects the same answers.

A start time can be booked online when all of this is true:

1. It is on the salon's grid (every 15 minutes, unless changed), no sooner
   than the shortest notice and no later than the furthest day ahead.
2. The salon isn't closed that day.
3. The appointment fits inside one stretch of the person's working hours:
   the salon's, or their own.
4. It doesn't run into one of their breaks.
5. With its buffers, it doesn't touch their time off or another appointment
   that is pending or confirmed.

Buffers may run past closing time or into a break. They keep other
appointments away; they don't shorten the day.

"Anyone available" goes to whoever has the least booked that day, among those
who do the service and can be booked online. An appointment that moves stays
with the same person if they are free at the new time.

The salon itself isn't held to any of this. When the owner books outside
somebody's hours, during a break or time off, or over another appointment,
they get a warning that names the problem, and it goes ahead if they say so.
An appointment booked over another is marked `overlap_allowed`, and its time
still counts as taken for everybody else. Two things are refused even to the
salon: somebody who has left, and a service that is off the menu. A visit that
is already with somebody who has left can still change its time.

The room kept free around a visit is copied to it when it is booked. Changing
the service later changes new bookings only.

## Two people, one slot

Two requests can both look, both see a free slot and both write. That is why
the rule is a constraint and not a check:

- `appointments_no_overlap` is an exclusion constraint on person and occupied
  time. The second write waits for the first to commit and is then refused.
- For appointments booked over another on purpose, which the constraint
  skips, a lock per person makes writers take turns before they look. The
  lock's name has the salon in it, so that nobody at another salon can hold it.
- A request keeps its time from the moment it is made. If the salon books over
  it on purpose, it can still be confirmed.
- If a customer who doesn't mind who they see loses one person's slot, the
  next person who is free gets it. Otherwise they are told, keep everything
  they typed, and get that day's remaining times.

[`concurrent-booking.test.ts`](../tests/integration/concurrent-booking.test.ts)
runs these races on real connections.

## The same booking, sent twice

Before sending anything, the customer's browser makes up a token of 32 random
bytes. It does two jobs:

- **Sent twice, it is the same booking.** A double click, or a retry after the
  connection dropped, gets the first booking back instead of a second one.
- **Afterwards it is the key to that booking**: `/booking/<token>`. The
  database keeps only its hash. Links in emails are separate ones, made when
  the email goes out.

A link stops working 30 days after the visit. From then on, and at any other
salon, sending the same token again is refused instead of answered.

## Time

- Appointments are instants (`timestamptz`). Hours and breaks are minutes after
  midnight on the salon's clock, closures are dates, and `businesses.timezone`
  is what connects them.
- Every time on screen is the salon's, whoever is looking and wherever the
  server is. A customer whose device is in another zone is told so.
- An hour that the clocks skip or repeat follows PostgreSQL's rule: a skipped
  time counts with the offset from before the change, a repeated one means the
  second time round. [`time.ts`](../src/lib/time.ts) does the same.
- `UTC` means that no zone has been chosen. Online booking can't be switched
  on until one is: a constraint on `businesses` refuses it.
- Governments change their clocks, and Node.js and PostgreSQL each bring a copy
  of the world's rules. With the free times, the database says when it takes
  noon to be on each day. A day on which the app would disagree isn't offered,
  because 9 o'clock would be booked as 10, and the log says
  `[booking] comparing clocks failed`. Updating whichever is older settles it.

Hours can't run past midnight. A salon that is open until 2 AM would need its
night split over two days, and an appointment across midnight can't be booked
online. The owner can still make one.

## Status

| From | It can become |
| --- | --- |
| Pending | Any of the others |
| Confirmed | Completed, no-show or cancelled. Pending again only when it moves |
| Completed, no-show, cancelled | Confirmed, to correct a mistake |

A customer who moves a confirmed booking at a salon that approves each one is
asking again, so it goes back to pending.

Putting back a visit whose time has been given away asks first, like any other
booking over somebody.

Staff act on what is on their screen, which may be minutes old. So every move
and every change of status says which status, time and person it was about, and
is refused if that no longer holds. A change that turns out to be made already
counts as done, because a retry after a lost answer looks just like that.

The database enforces the table above for every client, and
[`0006`](../supabase/migrations/0006_appointment_history.sql) records who
changed what. Nobody can edit that record, including the salon.

## What is counted

- **Takings** are completed visits, at the price they were booked for. A visit
  from before today that nobody marked isn't in them, and the reports say how
  many of those there are.
- **Booked time** is the part of somebody's working hours that visits take. A
  minute shared by two visits counts once. Hours count from the day they
  joined, and not at all for somebody who has left.
- **A first visit** is somebody's earliest one that wasn't cancelled or missed.

## What a stranger can do

`anon` has no access to any table. It has six functions, and each returns only
what a page shows:

| Function | Notes |
| --- | --- |
| `get_booking_page` | Null for a salon that doesn't exist or isn't taking bookings, so the two can't be told apart |
| `get_booking_schedule` | Working hours and busy stretches, merged, without reasons or names, and only for days that can be booked |
| `create_booking` | Checks everything again, the price the customer was shown included |
| `get_booking`, `cancel_booking`, `reschedule_booking` | Only with the booking's token |

They run with their owner's rights, so each one is a security boundary. A new
one has to pin `search_path`, take execute away from `public`, and be added to
[`50_access_matrix_test.sql`](../supabase/tests/50_access_matrix_test.sql),
which fails for any table or function it doesn't know.

Expected refusals are raised as a bare code that
[`errors.ts`](../src/features/booking/errors.ts) puts into words:
`slot_unavailable`, `service_unavailable`, `price_changed`, `booking_closed`,
`invalid_contact`, `too_many_bookings`, `booking_not_found`, `not_changeable`,
`too_late`, `too_many_changes`, `invalid_link`.

Three brakes are built in: five upcoming online bookings for one email address,
60 new ones an hour for one salon, and five moves a day for one booking. They
limit the damage of a script; they don't replace rate limiting in front of the
app ([launch checklist](launch-checklist.md)).

The salon's own records need only a name; an email address and a phone number
are required to book online.

A customer is matched by email address within the salon. An existing record is
never changed from the public form, because anybody can type anybody's address
there. What was typed is kept with the appointment, where the salon sees any
difference.
