# Architecture

## Shape

```
 iOS app (SwiftUI) ───────────────┐
                                  ├──►  Supabase: Postgres + auth + row-level security
 Web console (Next.js on Vercel) ─┘            ▲
        │                                      │ service role (webhook only)
        └── /api/stripe/* ◄──── Stripe ────────┘
```

- **One database, two clients.** Both the app and the console read and write Supabase directly as
  the signed-in user. What each person can see is decided by row-level security in Postgres, not by
  the clients.
- **Rules live in the database.** Booking a class, cancelling, check-in, building an athlete's
  calendar, saving a workout with its blocks, submitting a workout log and signing a waiver are Postgres functions. The iOS app and
  the web console call the same function, so they cannot drift apart.
- **Deadlock recovery retries the whole database request.** Membership changes and seat changes
  can acquire row locks in opposite order. The web and native clients retry PostgREST's confirmed
  `40P01` rollback up to twice with jittered backoff, preserving credit accounting and waitlist order.
  This recovers deadlock victims rather than eliminating lock cycles; sustained contention can
  still exhaust the retry limit. Other SQL errors, ambiguous network failures, and Stripe calls
  are not replayed by this mechanism. New database clients need the same transaction-boundary policy.
- **Stripe is the only payment system.** The web app creates checkout sessions and receives Stripe's
  webhook. The webhook is the single writer of paid memberships, enrollments and payment records.

## Build versus integrate

| Area | Decision | Why |
|---|---|---|
| Programming, logging, calendars, booking | Built | This is the product and the reason to leave Wodify |
| Auth, database, API | Supabase | Managed Postgres with auth and per-row access rules; standard SQL, exportable at any time |
| Payments, subscriptions, receipts, card retries, tax | Stripe | Card data never touches our systems; failed-payment recovery and receipts come built in |
| Billing self-service (update card, invoices) | Stripe customer portal | No custom billing screens to maintain |
| Web hosting | Vercel | Zero-ops hosting for Next.js |
| Instruction video | Links (YouTube or any host) | No video pipeline to run in the pilot |
| AI for coaches | Anthropic, optional | Reading a whiteboard and drafting text; hidden without a key, and never on the path of saving or sending |
| Waiver signing | Built: typed name + timestamp + IP + device | Enough for a gym waiver; swap for an e-signature vendor if counsel requires |
| Accounting, merchandise | Not integrated yet | CSV export covers the pilot; QuickBooks and Shopify are later phases |

## Roles and data isolation

| Role | Can |
|---|---|
| Athlete | Own profile, memberships, bookings, calendar, logs, purchases |
| Coach | All of the gym's programming and classes; members' training and attendance. No financials, no role changes |
| Admin | Everything in the gym, including members, plans, payments and reports |
| Owner | As admin, and the only role that can create or change another owner |

Every business table carries a `gym_id`. The pilot has one gym, but nothing assumes it: adding a
second gym is new rows, not a new schema. Athletes are one identity across gym membership and online
programs.

Specific protections, each covered by a test:

- Athletes cannot see unpublished or not-yet-due workouts, or locked program weeks — the content is
  withheld by the database, not just hidden in the app.
- Bookings, memberships, enrollments and payments cannot be written by clients. Athletes act through
  functions that check the rules; money tables are written only by the Stripe webhook.
- The TV display reads through a secret token and exposes only workout content, the next class
  and a checked-in count. Athletes' first names appear only if staff switch that on.
- The check-in QR code changes every 30 seconds. It is derived on the phone from a per-athlete
  secret that only that athlete can read, and verified in the database, so a screenshot stops
  working within about a minute.
- Athletes change their own membership (freeze, resume, cancel) through one server endpoint that
  updates Stripe first and the database second, so billing and access cannot disagree.
- Role, membership, enrollment, plan and program changes are written to an audit log.

## Payments and the App Store

- **Gym memberships, class packs and drop-ins** are services delivered in person. Apple allows these
  to be sold with a normal card payment, so the app opens Stripe Checkout in an in-app browser.
- **Online programs** are digital content. Apple's rules require in-app purchase for digital goods
  sold inside an app, with an exception that lets apps on the US storefront link out to a web
  purchase. So: programs are bought on the website; the app shows what the athlete owns; and the
  "view on website" link appears only on the US storefront and can be switched off from the console
  (Plans & settings) without an app update. If Hyrox later wants in-app purchase, entitlements
  are already separate from how they were paid for.
- Stripe fees are recorded per payment from Stripe's own balance records, so reports show gross,
  tax, fees, refunds and net separately rather than assuming fees.

This is a product reading of Apple's guidelines, not legal advice. The rules for external purchase
links have changed several times; confirm the current position before submission.

## AI for coaches

Two helpers in the web console: importing a workout (`/api/ai/import`) and drafting a reply to an
athlete (`/api/ai/reply`). `apps/web/src/lib/ai/client.ts` is the only code that calls Anthropic.

- **It fills in forms and does nothing else.** The AI has no tools and no database access. Its answer
  is checked against a fixed format, then by the same rules as a coach's own typing, and shown for the
  coach to edit and save or send. Pasted text, photos and athletes' notes are treated as material.
- **What is sent.** An import sends the coach's text or photo and the names in the exercise library.
  A reply sends one session's results and notes, what was prescribed, and up to three earlier results
  plus records for the same lifts. The athlete's name, email and phone number are removed from all of
  it, along with anything shaped like an email or phone number. Notes are free text, so other personal
  details can remain; that is why replies stay off until an admin turns them on.
- **What is kept.** `ai_usage` holds who asked, when, which helper and the token counts, never content.
- **The limit is in the database.** `claim_ai_request` counts a request before it is made, one at a
  time per gym, so requests that arrive together cannot pass `gyms.ai_daily_limit`.
- **Routes, not server actions.** Next runs a page's actions one at a time, so an import run as an
  action would hold up "Save workout" until it finished.

## Community

Athletes cannot read each other's profiles, logs or community rows. Everything they see of each other
comes from functions in `20261230000001_community.sql`, which return a short name ("Alex R.") and only
what was shared.

- **Off until joined**, and only for people with a membership, a program under way or a place on the
  staff. Leaving deletes their posts, comments and high-fives, but not their training.
- **A post points at the log** and shows it as it is now, so correcting or deleting a result corrects
  or deletes the post. Notes, RPE and coach feedback are never returned.
- **Leaderboards** rank a block on what the coach asked athletes to record: an AMRAP by reps, otherwise
  time, load, distance, then reps. Results are ranked for members who joined and left the
  leaderboard switch on. Gym screens need a second switch from the member and one from staff.
- **Blocking** hides two people from each other everywhere. **A report** hides something from whoever
  reported it at once, and from everyone after three open reports, until staff keep it or take it down
  on the Community page. The reported words are kept even if the author deletes them.
- **Muting** outlives leaving and joining again. What staff take down or mute is in the Activity log.

## Apple Health

`Hyrox/Data/Health.swift` is the only file that talks to HealthKit. The rules for which recorded workout
belongs to a log are in HyroxCore (`HealthMatch.swift`), where they are tested.

- **Read when shown, never stored.** The app keeps only which workout an athlete picked, on the phone.
- **It asks rather than guesses.** A workout during a class they booked, or the only training that day, is
  matched. Otherwise the athlete picks.
- **It writes only what it knows:** when a live workout started and ended. If a watch recorded the same
  session, nothing is saved, and a copy saved before the watch synced is deleted.
- **Two numbers can leave the phone:** average heart rate and calories, when the athlete switches that on
  for a post (`community_posts.heart_rate`, `calories`). The gym's screens never show them, and they must
  not be used for advertising or sent to the AI feature.
- **Apple does not say when reading was refused.** It looks like a day with no workouts, so that card
  explains where to check.

## WHOOP

The app asks our website (`/api/whoop`), and `lib/whoop.ts` is the only file that talks to WHOOP. WHOOP's
API terms shape the design: no permanent copies, no use with AI, nothing shown to others without an
explicit opt-in, and its numbers always labelled as WHOOP's.

- **Workouts and recovery are never stored,** logged or cached. They are read when a screen needs them.
- **The connection** is in `whoop_connections`, which only the server can reach. The keys are encrypted
  with a key made from the client secret and tied to the member.
- **Renewing keys** cancels the old pair at WHOOP, so one request takes `renewing_until` and the others
  wait. A pair is saved only if the connection is still the one that was read (`version`).
- **Signing in** opens WHOOP's page in a private browser, which returns straight to the app. The app checks
  the `state` it made up, then sends the code with the member's own session, so nobody can attach their
  WHOOP to someone else's account or the reverse.
- **Shared numbers** (`community_posts.strain`, `effort_from`) are a copy the member asked for.
  `forget_whoop` removes them together with the connection. The gym's screens never show them.
- **The same rules as Apple Health** decide which workout belongs to a log. The WHOOP app can also save its
  workouts in Apple Health; that second copy is not shown.

## Camera tracking

A computer in the gym (`services/vision`, "the box") watches the cameras and sends the website one note
per set. The website (`/api/vision/*`, `lib/vision.ts`) passes it to the database, and the app offers it
to the member to confirm. The full account is in [vision.md](vision.md).

- **The cameras never write a log.** `vision_sets` are drafts only the member can read. They fill the
  log form (`VisionFill` in HyroxCore) and `submit_workout_log` saves what the member confirms, as before.
- **The box is told a visit, not a person.** A scan (`check_in_with_code`) opens a `vision_sessions` row
  for a member who agreed; `vision_roster` hands the box its id and where to look. Names, emails and
  membership never reach the box.
- **Consent is its own record.** `vision_policies` holds the versioned wording, `vision_consents` who
  agreed to which version, with name, time, IP and device. A face photo is a second kind of consent.
  Withdrawing deletes the member's sets, sessions and photo in the same transaction.
- **The box holds a key** (`hvb_` and 64 hex), shown once. Only its SHA-256 is stored. Every route asks
  the database which gym the key belongs to; an unknown key gets the same answer as a wrong one.
- **The server does not trust the box's clock or its claims.** `ingest_vision_events` drops anything about
  a visit that is not this gym's, has ended, or belongs to a member who has since said no, and anything
  dated before the scan or in the future. A resent event is recognised by its id.
- **Face photos** are in `vision_faces`, which only the server can reach, encrypted with a key made from
  `VISION_PHOTO_KEY` and tied to the member. The box fetches one only for a visit under way.
- **Kept briefly.** `clean_vision` runs nightly: sets and visits older than `gyms.vision_retention_days`,
  and photos of members not seen for a year.
- **Heart rate** is read from Apple Health on the phone for each set and rest, and is not stored.
- **A language model is not in the path.** The box measures with small pose models. An optional second
  opinion on uncertain sets is off by default, because it sends face-blurred stills to a provider.

## Push notifications

Booking or reply changes → `push_queue` → a database job each minute → `/api/push/send` → Apple → phone.

- **Triggers fill the queue**, one row per phone, so every route that promotes a waiter or cancels a
  class is covered. Nothing is queued for a switch that is off, or for what athletes did themselves.
- **Checked again when sending.** `claim_push` drops rows that are no longer true: the place was given
  up, the class is back on, the reply was deleted, the switch was turned off, or the class started.
  `confirm_push` asks the same about each one again once Apple is connected, so a phone that changes
  hands in between does not show the first athlete's news.
- **Repeats.** Two runs cannot claim the same row. A failed send is tried at most three times, five
  minutes apart, and a retry replaces the earlier notification on the phone.
- **Who can reach it.** Athletes can only add or remove a phone for themselves; the queue is
  server-only. A phone belongs to whoever signed in last, and signing out removes it. The route needs
  its own secret, which the database reads from Supabase Vault.
- **What is sent.** Class name and time, or the workout's title. Never the coach's reply, since a
  locked phone can be read by anyone.
- **Only `lib/push/apns.ts` talks to Apple**, using Node's own `http2` and `crypto`.

## Dates and time zones

Workout dates, program start dates and expiry dates are calendar days on the gym's clock. They are
stored as dates, compared in the gym's timezone on the server, and handled in the app by a
timezone-free date type — so an athlete travelling sees the same training day as the gym.

## Deferred, by design

Sign in with Apple, Android, QuickBooks, Shopify, AI coaching for athletes, the competition module, and everything about licensing
to other gyms.
