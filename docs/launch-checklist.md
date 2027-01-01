# Launch checklist

What stands between this repository and a real salon using it. Items are
grouped by when they are needed. Each says how to tell that it is done.

Everything here is **open**, unless it is ticked. What the code does already is
in the [README](../README.md) and the [audit](audit.md).

## 1. Before the first real salon

### Decisions only the owner can make

- [ ] **Who runs it.** A legal entity, a support address, and somebody who
      answers it. *Done when the address is on the front page and in the
      emails.*
- [ ] **Terms and a privacy policy.** SalonFlow holds the names, addresses and
      visits of people who never signed up for it, on behalf of the salons.
      That makes it a processor in many countries, which takes a data
      processing agreement and a list of subprocessors (hosting, database,
      email). *Done when a lawyer has read them, and sign-up and the booking
      form link to them.*
- [ ] **How long things are kept.** Backups, logs, and the salons that were
      closed. *Done when the numbers are in the privacy policy and configured.*
- [ ] **What to say about email.** Launching without it is possible: customers
      are told on screen that none is coming. It is not advisable, because
      nobody is reminded and a lost link means calling the salon.

### Database

- [ ] **Approve and apply migrations `0004` to `0011`**, on a copy first, then
      for real, and before the app that needs them is deployed. Nothing in this
      repository does it by itself.
      [What changes for existing salons](supabase-setup.md#upgrading-a-project-that-has-salons-in-it).
- [ ] **Backups that have been restored once.** Point-in-time recovery if
      losing a day of bookings is not acceptable, and for salons it isn't.
      *Done when somebody has brought a copy back and signed in to it.*
- [ ] **Schedule `delete_closed_accounts()`** every night
      ([how](accounts.md#closing-a-salon)). Until then the 30-day promise in
      Settings is only kept if somebody runs it by hand.
- [ ] **Run the project's own security and performance advisors** and look at
      each finding.
- [ ] **The same clock rules in the database and the app**
      ([why](scheduling.md#time)). Between Node.js 24.18 and PostgreSQL 17.11
      they differ for Alberta, Morocco and Western Sahara. *Done when no
      `comparing clocks` shows up in the log for the zones your salons are in.*

### Sign-in

- [ ] **Your own SMTP service, the two email templates, confirmation of
      addresses and secure password change**
      ([settings](supabase-setup.md#3-set-up-sign-in)). *Done when somebody has
      signed up and reset a password on another device than the one they asked
      from.*
- [ ] **Limits on guessing passwords.** Sign-in goes through the web server, so
      to Supabase everybody has the same address, and its limits per address
      would hit everyone together. Either forward the visitor's address
      (`Sb-Forwarded-For`, which needs a secret key on the server) or limit
      sign-in in front of the app. *Done when many wrong passwords from one
      address are slowed down and another address is not.*
- [ ] **Leaked-password protection** switched on, and two-step sign-in
      considered: one stolen password opens a salon's whole customer list.

### Protection from abuse

- [ ] **Rate limits by visitor** on `/book/*`, `/booking/*`, `/login`,
      `/signup` and `/forgot-password`, at the host or a proxy. The database
      has brakes of its own (five upcoming bookings for one address, 60 an hour
      for one salon, five moves a day for one booking). A script can still make
      60 an hour with made-up addresses. While it does, real customers are told
      to contact the salon, even if the script cancels every one of them.
- [ ] **The same for the database's own API.** The publishable key is not a
      secret, and `create_booking` can be called with it without going through
      the app. Limits at the app's edge don't see that. *Done when a script
      that calls the API directly is stopped too.*
- [ ] **A challenge** (Turnstile or similar) ready to switch on for booking
      and sign-up. It will need an entry in the content security policy.
- [ ] **A way to undo an attack**: cancelling many made-up bookings at once
      without writing to anybody about it.

### Email

- [ ] **A provider, a domain set up for sending, and something that runs the
      sender every minute**
      ([steps](notifications.md#connecting-a-provider)).
- [ ] **Bounces and complaints handled.** Providers suspend accounts that keep
      writing to addresses that don't exist.
- [ ] **An alarm when the queue stops.** Messages older than two days are
      skipped, not sent late, so a sender that died is otherwise only noticed by
      customers. *Done when stopping the sender on purpose wakes somebody up.*

### Hosting

- [ ] **A host with a Node.js server** (22.18 or newer), HTTPS, and the
      app's own domain. Add `Strict-Transport-Security` there once the domain is
      final.
- [ ] **Environment variables set where the app is built.** Without them the
      build is the demo: it says so on every page, but it is still the wrong
      site to show a salon. *Done when the deployment fails, or a check after it
      does, if `/dashboard` shows the word Demo.*
- [ ] **A staging copy** with its own database, to try every release on.
- [ ] **Monitoring**: errors (they go to the server's log as
      `[scope] action failed`, with personal details masked), uptime of the
      front page and of `/up`, which answers 204 as long as the app can reach
      its data and 503 when it can't, slow queries, failed messages. *Done
      when an error on purpose reaches somebody.*

### Trying it for real

- [ ] **On real devices.** Everything was tried in Chrome, on emulated phones.
      Safari on an iPhone, Chrome on an Android phone and Firefox have not been
      tried.
- [ ] **With screen readers.** Automated checks and keyboard tests pass; nobody
      has yet booked with VoiceOver, TalkBack or NVDA.
- [ ] **With one friendly salon for a few weeks**, next to whatever it uses
      now. *Done when the owner stops using the other one without being asked.*
- [ ] **Under load.** On a development machine, with 125,000 appointments at
      one salon, the database worked out a month of free times in less than 10
      milliseconds and took a booking in 15 or less. Nothing has been measured
      with the app in front of it, many people at once, or a hosted project.

## 2. Before taking money

- [ ] **What is sold.** The price list is a draft. Of all the limits in it,
      only the size of the team is enforced. Three things on it don't exist and
      are marked as planned ([`plans.ts`](../src/features/account/plans.ts)).
- [ ] **A payment provider**: checkout, a customer portal, and a webhook that
      is the only thing that writes plans
      ([what it adds](accounts.md#what-a-payment-provider-would-add)).
- [ ] **What happens when a payment fails.** Decide it before it does. A salon
      that can't open today's appointments has lost its day.
- [ ] **Tax, invoices, refunds**, and cancelling as easily as signing up, which
      several countries require.
- [ ] **What the free preview turns into** for the salons that are on it, and
      how they hear of it in time.

## 3. Before growing past a handful of salons

- [ ] **More than one sign-in for each salon.** Today one person owns the
      account, and everybody at the desk would have to share the password.
      Needs invitations and roles, in the database's policies and not only on
      screen. Of everything on this page, salons with staff will ask for this
      first.
- [ ] **Bringing customers along.** Exporting works; importing a list from
      another product doesn't exist.
- [ ] **Deposits or a card on file**, if no-shows matter to the salons that
      join. Needs payments first.
- [ ] **Text messages.** Many salons remind by SMS. The queue doesn't care how a
      message goes out, but only email is written, and a phone number needs
      consent of its own.
- [ ] **Several locations**, promised as planned on the price list.
- [ ] **Other languages, currencies and clocks.** Everything is in English, in
      US dollars, with AM and PM.
- [ ] **Hours past midnight**
      ([why not yet](scheduling.md#time)).
- [ ] **A stricter content security policy.** Scripts written into a page are
      allowed today, so the policy limits what an injected script could reach,
      but doesn't stop it from running. There are two ways to do better:
  - A nonce for each request. `src/proxy.ts` would make one, and every page
    would have to be rendered on request. The front page and the sign-in pages
    are built ahead today, and would be slower and cost more.
  - Hashes from the build (`experimental.sri` in Next.js). Pages stay as they
    are, but the feature is experimental, and the small scripts that Next.js and
    the theme switch write into each page need an answer first.

## Already in place

- [x] Row-level security on every table, tested with several salons against the
      database, the API and the app
- [x] Booking rules enforced by the database, with the same answers as the app
- [x] No secret key in the web app
- [x] Security headers: content security policy, no framing by other sites, no
      guessing of file types, no full addresses to other sites
- [x] Logs without names, addresses, phone numbers or links
- [x] Export of a salon's records, and closing an account with 30 days to
      change one's mind
- [x] Checks on every change: lint, types, unit tests, SQL suites, the demo and
      the local stack in a browser
