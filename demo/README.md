# Demo

A gym that looks lived in, and scripts that photograph and film the product with it. Every person,
payment and result is made up. None of this is part of the product, and none of it may be pointed at a
real database.

## The console, the website and the TV

```bash
pnpm db:start && demo/load.sh
```

Build and start `apps/web` on port 3000 with these set, so the AI buttons and card payments look switched on:

```bash
ANTHROPIC_BASE_URL=http://127.0.0.1:4010 ANTHROPIC_API_KEY=demo ANTHROPIC_MODEL=demo STRIPE_SECRET_KEY=sk_test_demo pnpm --filter @furygym/web start
```

```bash
FULL=1 node demo/screens.mjs demo/output/web
```

```bash
node demo/films.mjs demo/output/films
```

AI answers in the films are prepared samples from `lib.mjs`, not a model's. Add names to `films.mjs` to
record only those. It needs `ffmpeg`.

To click around yourself, sign in as `owner@`, `coach@` or `alex@furyco.test` with the password in
`supabase/seed.sql`. The gym's clock is set so that it is shortly before the 9 AM class, so load it again
if it has been a few hours.

## The iPhone app

Films need a Mac with Xcode. The "Demo of the iPhone app" workflow does it on GitHub whenever
`demo/iphone/` changes, or by hand from the Actions tab, and attaches the result as `iphone`.

- `Films.swift` walks through the real app in the simulator. `apps/ios/demo.yml` adds it to the project.
- `gateway.mjs` stands in for the backend, because GitHub's Macs cannot run Docker: the same database and
  rules in a plain Postgres, with only the sign-in calls the app makes. It also plays the other people:
  a member who gives up a place, a coach who replies, the front desk.
- Notifications carry what our server sends, but are delivered by the simulator rather than by Apple.
