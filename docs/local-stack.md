# The local stack

A real PostgreSQL, real sign-in and the real REST API, all on your own
machine, with three made-up salons in it. Use it to work on anything that
depends on accounts, row-level security or persistence, without touching a
hosted Supabase project.

The demo (`npm run dev`, `npm run demo`) needs none of this.

## What you need

- Docker, running
- Node.js 22.18 or newer (the scripts share date code with the app, which is
  TypeScript, and older versions can't load it)
- `npm install`

The Supabase CLI is fetched by `npx` at a pinned version. It isn't a
dependency of the project, because installing it downloads a binary that
most work here doesn't need.

## Everyday use

```sh
npm run stack          # start it; the first time also makes the salons
npm run stack:dev      # the app against it, http://localhost:3000
npm run stack:serve    # the same as a production build
npm run stack:mail     # send the email that is due, to the inbox on this machine
npm run stack:reset    # apply the migrations afresh and make the salons again
npm run stack:stop     # stop it; what's in it is kept for next time
```

The first start downloads the images, which takes a few minutes. After that
it takes seconds.

These commands pass the stack's address to the app themselves, so they work
beside a `.env.local` that points somewhere else, and never change it.

## The three salons

They have nothing to do with each other, and each is set up differently, so
that one database covers most of what a salon can be:

| Salon | Where | Online booking |
| --- | --- | --- |
| Harbor & Vine Salon | New York | Confirms bookings by itself |
| Northside Barbers | Chicago | The owner approves each request |
| Lumen Skin & Lash | Phoenix, which has no daylight saving time | Paused |

Every salon has staff with their own hours, breaks and time off, a planned
closure, nine weeks of past visits, two weeks of bookings ahead and a few
bookings made online. One person is a customer of two of them, and one phone
number belongs to different people in two of them. Neither may ever show.

The owners sign up and enter their data through the same API the app uses,
under row-level security. Only `stack:mail` has a key that skips those rules,
because whoever sends email has to see every salon's queue
([docs/notifications.md](notifications.md)). The owners' email addresses are printed when the salons are made. Their passwords
are random, and are written with the booking links to
`supabase/local-salons.json`, which git ignores.

## Tests that use it

```sh
npm run test:stack       # tenant isolation through the API, and the app's own queries and actions
npm run test:e2e:stack   # whole workflows in a browser, against a production build
```

Both use the salons that are there. A run leaves a few made-up bookings
behind; `npm run stack:reset` clears them.

The browser tests start the app themselves if nothing answers on port 3120.
If something does, they use it, so stop an old build before testing a change.

## Good to know

- It listens on ports 54521 (API), 54522 (PostgreSQL) and 54524 (caught
  email), chosen to stay clear of the CLI's usual ones in case another project
  uses those.
- [`supabase/config.toml`](../supabase/config.toml) describes this stack only.
  It allows sign-up without confirming an email address, so never send it to a
  hosted project with `supabase config push`.
- The scripts refuse any address that isn't this machine.
- To look inside:
  `docker exec -it supabase_db_salonflow psql -U postgres`.
