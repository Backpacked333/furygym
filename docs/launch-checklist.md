# Launch checklist

Nothing below has been done yet: this build created no accounts and deployed nothing. Steps are in
the order they depend on each other.

For who has to supply what, the acceptance tests and the handover, see `docs/ship-plan.md`.

## 1. Backend (Supabase)

1. Create a Supabase project for production (a second one for staging is worth having).
2. Link and push the schema from the repo root:

   ```bash
   pnpm exec supabase link --project-ref YOUR_PROJECT_REF
   ```

   ```bash
   pnpm exec supabase db push
   ```

   Do **not** run the seed against production — it creates demo accounts with a published password.
3. In Authentication settings: turn on email confirmation, set the site URL to the web app's HTTPS URL,
   and allow `https://YOUR_DOMAIN/auth/callback` as a redirect URL. Configure a real email sender (SMTP).
   Install `supabase/templates/confirmation.html` and `supabase/templates/recovery.html` as the
   Confirm signup and Reset password templates. Their `/auth/confirm` links work across browsers
   and devices, including accounts created in the native app. The default PKCE template also works
   for web recovery through `/auth/callback`, but requires the browser that requested the email.
   Native password recovery opens the web flow; use the new password to sign back into the app.
4. Create the first owner: sign up through the web app, then run in the SQL editor:

   ```sql
   update public.gym_members set role = 'owner'
   where user_id = (select id from auth.users where email = 'owner@example.com');
   ```
5. In the console → Plans & settings: set the gym's timezone, replace the placeholder waiver with
   the approved text, and create the real membership plans.
6. Enable Supabase's automated backups and note the recovery procedure.

## 2. Web app (Vercel)

1. Create a Vercel project from this repository with root directory `apps/web`.
2. Set the environment variables from `apps/web/.env.example`. `SUPABASE_SERVICE_ROLE_KEY` and the
   Stripe keys are server-only secrets.
3. Point the production domain at it and set `NEXT_PUBLIC_SITE_URL` to that domain.
4. Use Node 22, matching CI. Keep preview and production databases and auth URLs separate; never
   give a public preview the production service-role key or load demo data into production.
5. Verify signup confirmation and password recovery using the actual delivered emails, including
   a second browser, invalid/used links, and sign-in with the new password. An anonymous request
   to `/admin` must redirect to sign-in; an athlete must never see staff/financial pages.
6. Open `https://YOUR_DOMAIN/api/health`. It must answer `{"status":"ok","database":"ok",...}`;
   `"payments":"off"` until both Stripe secrets are set and `"push":"off"` until the push keys are. Point an uptime monitor at it: it
   answers 503 when the database cannot be reached or a required variable is missing.

### AI for coaches (optional)

Leave both variables empty and coaches see no AI buttons.

1. Create an API key in the client's Anthropic account, in a workspace used for nothing else, and set
   a monthly spending limit there.
2. Set `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` in Vercel and redeploy. Check that the model's data
   retention suits the client: some models require Anthropic to keep requests for 30 days.
3. **Try it before coaches do.** It has only been tested against a stand-in, not the real AI. Import
   about ten real workouts, including messy photos, and note what was wrong and what it cost.
4. Draft replies send athletes' results and notes to Anthropic. Before switching them on in
   Plans & settings, add this to the privacy policy and check the App Store privacy answers.
5. Requests can take up to two minutes; the routes ask Vercel for 180 seconds. Check the plan allows it.

### Push notifications (optional)

Until all of this is done nothing is sent, and what was queued expires instead of arriving later.

1. Finish section 4 steps 1 and 2 first. Then in Apple Developer → Certificates, Identifiers &
   Profiles: turn on **Push Notifications** for the app's bundle ID (not the `.widgets` one), and
   create a key with **Apple Push Notifications service** enabled for both sandbox and production.
   Apple lets you download the `.p8` file once.
2. In Vercel set `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, `APNS_PRIVATE_KEY` (the whole text
   of the `.p8` file) and `PUSH_SECRET` (long random text), and redeploy. Health must show `"push":"on"`.
3. In the Supabase SQL editor, with your domain and the same secret:

   ```sql
   select vault.create_secret('https://YOUR_DOMAIN', 'push_site_url');
   select vault.create_secret('THE_SAME_PUSH_SECRET', 'push_secret');
   ```

   If deployment protection covers the production domain, the job cannot reach the site.
4. Add to the privacy policy that the app stores a device identifier to send notifications, and
   answer "Device ID" in App Privacy (section 4, step 7).
5. Do the "Notifications" tests in `docs/ship-plan.md` on a real iPhone. A build run from Xcode uses
   Apple's test service and a TestFlight build the real one, so try both. Also cancel a class an
   athlete has a reminder for: the reminder should not fire. iOS does not promise that if the app was
   force-quit.

If one does not arrive, look at the queue. `result` is `sent`, `skipped` (no longer true), `gone`
(the app was removed) or what went wrong; empty with `attempts = 0` means the job is not reaching
the site:

```sql
select created_at, kind, attempts, done_at, result from public.push_queue order by created_at desc limit 20;
select status_code, error_msg, created from net._http_response order by id desc limit 5;
```

### Community

Needs no account or key: it is there once the migrations are applied, and empty until members join.

1. Decide who looks at **Community** in the console, and how often. Apple expects a report to be
   answered promptly. Open reports also show under "Needs attention" on the dashboard.
2. Add to the terms: no bullying, hate, sexual content or spam; the gym removes it and can stop someone
   posting. Members agree to these terms when they join. Add to the privacy policy what a shared
   workout shows, and that leaving deletes it.
3. Keep the support email in Plans & settings current. The app links to it from Community settings.
4. In App Store Connect, answer "Other User Content" in App Privacy, and say in the age rating
   questions that the app has user-generated content.
5. To show results on the TV, switch on "Show today's results" on the Displays page. Only members who
   agreed in the app appear.

### Apple Health

1. In the Apple Developer account, turn on **HealthKit** for the app's bundle ID (not the `.widgets` one).
2. Add to the privacy policy: the app reads workouts, heart rate and active energy from Apple Health if
   an athlete connects it, shows them on their phone, and stores only the average heart rate and calories
   they add to a workout they share. Apple rejects apps that use HealthKit without this.
3. In App Privacy, answer "Health" as well as "Fitness". Mention Apple Health in the App Store description.
4. On a real iPhone with an Apple Watch: record a workout during a class and log it; log one on a day with
   two recorded workouts; finish a live workout with and without the watch recording, and check Apple
   Health has it once; refuse access and read the card; share with and without heart rate.

### Camera tracking (optional)

Nothing about cameras shows in the app until this is done. None of it has been tried on a real camera.
Read [vision.md](vision.md) first.

1. **Law first.** Name the state the gym is in and have counsel there review the two drafts on the
   console's Cameras page (camera tracking, and the face photo). Several states have their own laws on
   biometric information; the face photo is the part most likely to be affected. Do not publish the
   wording, and do not switch cameras on, before counsel has approved it. If counsel advises against the
   face photo, leave its wording unpublished and the app will not offer it.
2. Signs at the entrance saying cameras are used for workout tracking. No camera with any view into
   changing rooms, toilets or showers. Cameras on their own network, not the members' Wi-Fi.
3. In Vercel set `VISION_PHOTO_KEY` to 32 or more random characters, if face photos will be offered, and
   redeploy. Losing or changing it makes every stored photo unreadable; members would give one again.
4. In the console: publish the approved wording, add the places, add a box and copy its key, switch
   camera tracking on. Set how many days the cameras' notes are kept, and state the same number in the
   wording and the privacy policy.
5. Add to the privacy policy what the Cameras section of the website's privacy page already shows, and in
   App Privacy answer "Photos or Videos" (the face photo) as well as the existing answers.
6. Set up the box as in `services/vision/README.md`.
7. Run the pilot in section 7 of [vision.md](vision.md) with staff before any member is told about it. The
   result that must be zero: a set appearing in the wrong person's app.
8. On a real iPhone: agree, scan in, be followed, confirm what was noted, tap "I'm at ..." after being
   lost, take the agreement back and see the notes gone. With an Apple Watch workout running, check the
   heart rate beside each set.

### WHOOP (optional)

Nothing about WHOOP shows in the app until this is done. Start early: only 10 members can connect at first.

1. The gym creates an app at `developer.whoop.com`, with its own WHOOP account, a contact email and the
   privacy policy address. Redirect URL: `hyroxgym://whoop/connected`. Scopes: `read:workout`,
   `read:recovery` and `offline`. Read WHOOP's API terms and brand guidelines before agreeing to them.
2. In Vercel set `WHOOP_CLIENT_ID` and `WHOOP_CLIENT_SECRET`, and redeploy. `/api/health` must show
   `"whoop":"on"`. Changing the secret later disconnects everyone, who then connect again.
3. Add to the privacy policy: if an athlete connects WHOOP, the app reads their workouts and recovery and
   shows them to that athlete only; it stores the connection, and the numbers they add to a workout they
   share; disconnecting removes both.
4. On a real iPhone with a WHOOP: connect, say no on WHOOP's page, connect again, log a class, look at
   the recovery on Today, share with and without the numbers, disconnect in the app, and end the
   connection in the WHOOP app.
5. Once 5 members have connected, ask WHOOP for the next tier (100 members) in its developer dashboard.
   Each request is reviewed by hand.
6. Get WHOOP's written approval before naming it in the App Store description, ads, posts or a demo.

## 3. Payments (Stripe)

1. Decide which legal entity owns the Stripe account; payouts go to its bank account.
2. Add a webhook endpoint at `https://YOUR_DOMAIN/api/stripe/webhook` for these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`,
   `invoice.payment_failed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`,
   `charge.succeeded`, `charge.updated`, `charge.refunded`, `payout.created`, `payout.updated`,
   `payout.paid`, `payout.failed`.
3. Put the secret key and the webhook signing secret into Vercel.
4. In Stripe: enable the customer portal, email receipts, and failed-payment retries and emails.
5. **Test in Stripe test mode first**: buy a membership, a class pack and a program; let a
   subscription payment fail (card `4000 0000 0000 0341`); refund one. Check each shows correctly
   in the console and in Reports. This has not been done yet.
6. If sales tax applies, set up Stripe Tax and set `STRIPE_AUTOMATIC_TAX=true`.

### Webhook reconciliation

- A refund whose payment has not arrived returns HTTP 503 so Stripe retries it. Its `stripe_events`
  row keeps `processed_at = null` and a dependency message in `error`. Monitor unresolved rows;
  do not enable live billing until test-mode checkout/invoice/refund reordering is verified.
- After resolving a missing checkout/invoice, resend the refund from Stripe's event dashboard.
  Replays are idempotent and cannot reduce an already-recorded cumulative refund.
- Duplicate program payments are labeled for staff refund review. Refunding that duplicate does
  not revoke the original enrollment; only the checkout that granted access can revoke it.
- For legacy events already acknowledged incorrectly, compare the payment with Stripe first,
  then have an authorized operator clear only that reviewed event's `processed_at` and resend it.
  Never bulk-clear processed events or edit refund totals downward.

### Booking lifecycle policy

Cancelling a class releases booked/waitlisted reservations and returns unused debits once.
Already-attended and no-show history is retained, not silently converted into a refund. Increasing
capacity serves eligible existing waiters first. Inactive members lose new access and future
reservations, but retain their own logged history. A non-renewing pass is not a subscription:
its credits and existing expiry are unchanged by a renewal-cancellation request.

## 4. iOS app (Apple)

1. Enrol the business in the Apple Developer Program (the account that will own the app listing).
2. Register two bundle IDs, the app's (default `com.hyroxgym.athletics`) and its lock screen
   extension's (the same with `.widgets` on the end), and create the app in App Store Connect.
3. Create an App Store Connect API key (App Manager role).
4. On a Mac: fill in `apps/ios/Config/Config.xcconfig`, run `xcodegen`, and run the app on a
   device against the production backend. Walk every screen — this has not been done yet.
   During a workout, start a rest and leave the app: the countdown should show in the Dynamic Island
   and on the lock screen. In the simulator recordings the island stayed blank.
5. Replace the placeholder icon (`apps/ios/scripts/make-icon.py` shows where it lives) and theme
   colours (`apps/ios/Hyrox/Design/Theme.swift`, `apps/web/src/app/globals.css`).
6. Upload a build to TestFlight:

   ```bash
   cd apps/ios && bundle exec fastlane beta
   ```

   The lanes read their settings from environment variables listed at the top of
   `apps/ios/fastlane/Fastfile`. They are untested; expect to adjust signing on the first run.
7. Replace the generated stock pictures with the gym’s own ([where they are](mvp-scope.md#pictures)), then the
   App Store Connect listing: screenshots, description, support URL, privacy policy URL, and the
   App Privacy answers (match `PrivacyInfo.xcprivacy`: name, email, phone, health, fitness, purchase
   history, user ID, device ID — linked to the user, not used for tracking).
8. For App Review, provide a demo athlete account that has a membership and a program, and note:
   - Memberships and class packs are for in-person services at the gym, paid by card.
   - Online programs are purchased on the website; the app does not sell digital content.
   - Account deletion is at Account → Delete account.

### App Review risk to decide on

The link from the app to buy programs on the web is shown only on the US storefront. If review
objects, switch it off in the console (Plans & settings → "buy on the web" link) — no new build
needed. The alternative is selling programs through Apple in-app purchase, which costs Apple's
commission and needs additional development.

## 5. Before moving members off Wodify

- Export members, memberships and history from Wodify and plan how they map across. Stored cards
  cannot be copied; members re-enter a card, or Wodify's processor performs a token migration to
  Stripe (ask both for their process and timeline).
- Run the pilot in `docs/mvp-scope.md` first.
