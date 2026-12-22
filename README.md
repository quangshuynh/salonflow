<p align="center">
  <img
    src="docs/images/logo.png"
    alt="SalonFlow logo"
    width="600"
  />
</p>

# SalonFlow

<p align="center">
  <a href="https://github.com/quangshuynh/salonflow/actions/workflows/ci.yml">
    <img
      src="https://github.com/quangshuynh/salonflow/actions/workflows/ci.yml/badge.svg"
      alt="CI"
    />
  </a>
  <img
    src="https://img.shields.io/badge/Next.js-16.2.10-black?logo=next.js"
    alt="Next.js 16.2.10"
  />
</p>

SalonFlow runs a salon's day. Customers book on the salon's own page, every
appointment lands on one calendar, and the owner manages customers, staff,
services and takings from the same place.

**Status:** the whole path works with a real database, from a customer's first
visit to the owner's reports. It has not been launched: no email is sent to
anyone yet, nothing can be bought, and each salon has one sign-in. See
[what exists and what doesn't](docs/audit.md) and
[what launching takes](docs/launch-checklist.md).

## One booking, start to finish

A customer books on their phone. They pick a service, a person or anyone, and a
time that is really free, and need no account.

<p align="center">
  <img src="docs/images/booking-1-service.png" alt="The salon's booking page: its description, opening hours, address, and a menu with prices and durations" width="200" />
  <img src="docs/images/booking-2-time.png" alt="Four weeks of days to choose from, and the free times on the chosen day" width="200" />
  <img src="docs/images/booking-3-review.png" alt="The appointment to check before sending it: service, person, day, time, price and contact details" width="200" />
  <img src="docs/images/booking-4-sent.png" alt="The request is sent, and the time is held until the salon answers. Buttons to change the time or cancel" width="200" />
</p>

This salon answers each request itself, so it shows up on the dashboard. Others
confirm by themselves.

<p align="center">
  <img src="docs/images/dashboard-overview.png" alt="The dashboard: six requests to answer, today's figures, the schedule and how busy each person is" width="900" />
</p>

Confirmed, it is on the calendar with everyone else's.

<p align="center">
  <img src="docs/images/calendar-day.png" alt="One day on the calendar, a column for each person, with breaks, days off and the current time" width="900" />
</p>

The owner opens it to see who, what and how it came about, and marks it
completed, moves it or calls it off.

<p align="center">
  <img src="docs/images/appointment-panel.png" alt="An appointment beside the calendar: contact details, the customer's note, actions and history" width="900" />
</p>

And it counts: in the customer's history, and in the reports.

<p align="center">
  <img src="docs/images/customer-history.png" alt="The customer's page: one visit, forty dollars spent, and the completed appointment" width="440" />
  <img src="docs/images/reports-overview.png" alt="Reports: takings by day compared with the four weeks before, no-shows and the share booked online" width="440" />
</p>

`npm run pictures` takes all of these again from the demo.

## What it does

**For customers**
- A page for each salon at `/book/<name>`, with its colour, hours, address and menu
- Real openings, for one person or anyone available, on the salon's own clock
- Booking without an account; moving, cancelling and adding to a calendar from a
  private link
- Made for a phone and a thumb first, and for keyboards and screen readers

**For the salon**
- Calendar by day and by week, with a warning before booking over a break, a day
  off or somebody else
- Requests to answer, statuses, notes, and a record of who changed what
- Customers with their visits, spending and no-shows
- Staff with their own hours, breaks, time off and services
- Reports for 7, 28 or 90 days, against the stretch before
- Hours, closed days, booking rules, and what the emails will say
- All records as files, and closing the account

**Underneath**
- No double bookings, however many people press the button at the same moment
- One salon can't see or touch another's records: PostgreSQL refuses it, not the
  screen
- Daylight saving time, handled the same way by the app and the database

## Trying it

```sh
npm install
npm run dev
```

Open http://localhost:3000 for the front page,
http://localhost:3000/book/glow-and-co to book as a customer, and
http://localhost:3000/dashboard for the salon's side.

That is the demo: a made-up salon that needs no account, database or settings.
Bookings made there are kept in your browser for three days, so you can follow
one from the booking page to the reports. `npm run demo` serves the same as a
production build.

| To | Read |
| --- | --- |
| Run it with a real database on your machine | [docs/local-stack.md](docs/local-stack.md) |
| Connect a hosted Supabase project | [docs/supabase-setup.md](docs/supabase-setup.md) |
| Change how times are offered or booked | [docs/scheduling.md](docs/scheduling.md) |
| Connect an email provider | [docs/notifications.md](docs/notifications.md) |
| Manage plans, exports and closed accounts | [docs/accounts.md](docs/accounts.md) |
| See what is left before launch | [docs/launch-checklist.md](docs/launch-checklist.md) |
| Pick up the next piece of work | [docs/roadmap.md](docs/roadmap.md) |

## Built with

[Next.js 16](https://nextjs.org) (App Router, Turbopack), React 19 and
TypeScript; Tailwind CSS 4 and [shadcn/ui](https://ui.shadcn.com) on Base UI;
React Hook Form and Zod; Recharts; Supabase for PostgreSQL and sign-in; Vitest
and Playwright.

## How it is put together

```text
src/
  app/
    (marketing)/    Front page
    (auth)/         Sign in, sign up, reset a password
    (dashboard)/    The salon's side
    book/           The salon's public page
    booking/        One booking, opened by its private link
  components/       UI by domain; ui/ holds the shadcn/ui parts
  features/         Queries, actions and rules by domain
  lib/              Time, formatting, database clients, validation
supabase/
  migrations/       Schema, policies and booking rules
  tests/            SQL suites
tests/              Against a real database and the local stack
e2e/                Whole workflows in a browser
```

Pages put components together. Reading, writing and rules live in `features/`,
and each `queries.ts` decides in one place whether to use the demo's data or
Supabase. A read that fails is shown as a failure, never replaced with demo data.

A signed-in user's salon is read from their own `profiles` row, never taken from
the browser, and row-level security applies to every table. Rows refer to each
other by `(business_id, id)`, so that an appointment can't point at another
salon's customer. The booking page's visitors have no access to any table, only
to six functions that do what a customer may do
([more](docs/scheduling.md#what-a-stranger-can-do)).

## Checking it

| Command | What it proves | Needs |
| --- | --- | --- |
| `npm run lint` | Style and common mistakes | |
| `npm test` | Rules, queries and actions, one at a time | |
| `npm run build` | Types, and that it builds | |
| `npm run test:db` | Policies, constraints and booking functions in PostgreSQL, including an upgrade with rows in it | Docker |
| `npm run test:integration` | The app and the database offer the same times around clock changes; bookings at the same moment | Docker |
| `npm run test:e2e` | The demo in a browser: a booking end to end, keyboard, accessibility, five screen widths | Chrome |
| `npm run test:stack` | Three salons that can't reach each other, through the real API | [Local stack](docs/local-stack.md) |
| `npm run test:e2e:stack` | Booking, managing, signing up and recovering from failures, with a real database | Local stack, Chrome |

CI runs all of them on every pull request. The two browser suites build into
`.next`, so run one at a time.

## Limitations

- **No email reaches a customer**, and no payment can be taken. Neither has a
  provider, and the app says so where it matters.
- **One sign-in for each salon.** No invitations or roles yet.
- **English, US dollars, AM and PM.** Hours can't run past midnight.
- **Tried in Chrome**, on emulated phones; not yet on real devices or with screen
  readers.

The full list is in the [audit](docs/audit.md#known-limitations).

## Working on it

Work happens on `feature/*` branches and reaches `main` through a pull request.
Commits read `feat:`, `fix:`, `test:`, `docs:`, `refactor:` or `chore:` and say
what changes for whoever uses it.
