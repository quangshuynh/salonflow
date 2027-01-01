# Connecting a hosted Supabase project

SalonFlow shows its demo until these steps are done. Nothing breaks without
them.

To work with a real database on your own machine instead, see
[local-stack.md](local-stack.md). It needs no account, and it is the place to
try all of this first.

## 1. Create the project

1. Sign in at [supabase.com/dashboard](https://supabase.com/dashboard) and
   create a project near your customers. Keep the database password somewhere
   safe.
2. Wait until it is ready.

## 2. Apply the schema

With the Supabase CLI:

```sh
supabase link --project-ref <your-project-ref>
supabase db push --dry-run   # lists what it would apply
supabase db push
```

Or open the project's **SQL Editor** and run each file in
[`supabase/migrations/`](../supabase/migrations/) in the order of their names:

| Migration | Adds |
| --- | --- |
| `0001` | Businesses, profiles, customers, staff, services, appointments, row-level security |
| `0002` | Making a salon when its owner signs up |
| `0003` | Appointments can only refer to the salon's own customers, staff and services |
| `0004` | Time zones, booking pages, opening hours, schedules, breaks, closed days, time off, who does what |
| `0005` | No accidental double bookings; prices, buffers and notes kept with the appointment; status rules |
| `0006` | A record of who booked, moved and changed what |
| `0007` | Booking, moving and cancelling without an account |
| `0008` | The queue of email to customers |
| `0009` | Which plan a salon is on, and the size of its team |
| `0010` | Closing an account |
| `0011` | The salon's time zone at sign-up |

Never push `supabase/config.toml` (`supabase config push`). It describes the
local stack, where nobody has to confirm an email address.

### Upgrading a project that has salons in it

`0004` to `0011` only add to what is there, and none of them deletes a row.
Apply them **before** deploying the app that goes with them: it calls functions
that don't exist until then, while the previous version keeps working
afterwards.

1. Take a backup, and try the migrations on a copy first.
2. **Check that old appointments are at the right time**, before the new
   migrations. The previous version read a time that somebody typed on the
   clock of its server. Most servers run on UTC, and there 10:00 in New York was
   saved as 10:00 UTC, which is 5 in the morning. Look up a visit whose time the
   salon knows:

   ```sql
   select starts_at at time zone 'America/New_York' from appointments where id = '…';
   ```

   If it is wrong, put that salon's appointments right now. Once `0005` is in,
   its rule against double bookings gets in the way.

   ```sql
   update appointments
      set starts_at = (starts_at at time zone 'UTC') at time zone 'America/New_York',
          ends_at   = (ends_at   at time zone 'UTC') at time zone 'America/New_York'
    where business_id = '…';
   ```

3. `0003` refuses to run while an appointment refers to another business's
   customer, staff or service. It prints the query that lists them.
4. `0005` rewrites every appointment once and holds a lock on the table while
   it does. Pick a quiet hour if there are many.
5. Look at what `0005` reports: open appointments that already overlap are
   kept and marked, not moved.

What changes for salons that exist already:

- **Their time zone is unknown** and counts as UTC until the owner picks one
  in Settings. Until then the calendar shows appointments at UTC times. Set it
  for them if you know it:
  `update businesses set timezone = 'America/New_York' where id = '…';`
- **Hours** are set to 8 AM to 7 PM every day, which is what the booking form
  used to say, and everyone is put down for every service.
- **Online booking is off** until the owner turns it on.
- **Prices of past appointments** are taken from today's price list, because
  the price at the time was never recorded.
- **Staff with appointments can't be deleted** any more. Before, their
  appointments and takings went with them.

## 3. Set up sign-in

In the dashboard, under **Authentication**:

| Setting | Value |
| --- | --- |
| URL configuration: Site URL | Where the app is, such as `https://app.example.com` |
| URL configuration: Redirect URLs | The same with `/auth/confirm**` behind it |
| Email provider: Confirm email | On |
| Email provider: Secure password change | On. The app changes a password only for whoever has just opened the link in an email. This setting is for those who go around the app: they need to have signed in within the last day |
| Email provider: Require the current password, if the project offers it | On. It closes that day, and the links in emails work without it |
| Email provider: Minimum password length | 8, as the forms say |
| SMTP | Your own. The built-in service sends a handful of messages an hour and is meant for trying things out |

Then replace two of the **email templates** with the ones in
[`supabase/templates`](../supabase/templates):

| Template | File | Subject |
| --- | --- | --- |
| Confirm sign up | `confirmation.html` | Confirm your email address |
| Reset password | `recovery.html` | Choose a new password for SalonFlow |

With Supabase's own templates the links only work in the browser that asked
for the email, which fails for everybody who signs up on a computer and reads
mail on a phone. These carry a token that works anywhere. The one for a new
password opens a page that does nothing by itself, so a mail scanner that
follows links can't use it up.

## 4. Configure the app

Copy [`.env.example`](../.env.example) to `.env.local` and fill in both values
from the project's API settings:

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
```

(The older `NEXT_PUBLIC_SUPABASE_ANON_KEY` works too.)

They are built into the app, so set them where it is **built**, and build again
after a change. For `npm run dev`, a restart is enough.

## 5. Where things are

| Piece | File | Notes |
| --- | --- | --- |
| Demo or Supabase | `src/lib/db/env.ts` | The one place that decides |
| Server client | `src/lib/db/server.ts` | One per request; never keep it |
| Session refresh, sign-in wall | `src/proxy.ts` | Next.js 16 calls this `proxy.ts` |
| Whose data | `src/lib/db/context.ts` | Reads `business_id` from the caller's own profile |
| Sign-in and sign-up | `src/features/auth/` | |
| Reads and writes | `src/features/*/queries.ts`, `actions.ts` | |
| Online booking | `src/features/booking/`, `supabase/migrations/0007_…` | [scheduling.md](scheduling.md) |

The app only ever uses the publishable key. No secret key is needed or read by
it, and nothing accepts a `business_id` from a browser: writes take it from
`getBusinessId()`, and row-level security refuses anything else. Sending email
and deleting closed accounts do need the secret key, and run outside the app
([notifications.md](notifications.md), [accounts.md](accounts.md)).

Row-level security looks only at a row's own `business_id`. Everything that
refers to something else therefore does so by `(business_id, id)`, so that an
appointment in one salon can't point at another salon's customer, whoever
writes it.

## 6. Checking tenant isolation

```sh
npm run test:db      # policies and rules, straight against PostgreSQL
npm run test:stack   # three salons through the real API, on this machine
```

The first starts a throwaway `postgres:17-alpine` container, applies
[`00_auth_shim.sql`](../supabase/tests/00_auth_shim.sql) and every migration,
runs the suites in [`supabase/tests/`](../supabase/tests/), and removes the
container. Set `DATABASE_URL` to use an existing **disposable** database
instead.

The shim is for tests only. It recreates what Supabase provides: the `auth`
schema, `auth.uid()`, the roles, and the default grants. The grants matter:
without them the tests would pass because of `permission denied`, and not
because of row-level security.

Neither command ever touches a hosted project.
