# HabitFlow v3–v10 — Setup: database, push reminders, deployment

Everything here is free for ~100 users.

## 1. Apply the database changes (required)

v3 + v4 add tables (tasks, check-ins, weekly reviews, focus sessions, push
subscriptions, partnerships, sent-reminder keys) and columns (habit kind /
species / stacking, log skipped / slipped). All changes are **additive** —
nothing is dropped.

**Easiest — Neon web console (no network/port issues):**
open your project → **SQL Editor** → paste and **Run** each file once, in order:

1. [`prisma/manual/2026-12-11-v3-v4-upgrade.sql`](../prisma/manual/2026-12-11-v3-v4-upgrade.sql) — skip if already run
2. [`prisma/manual/2026-12-12-v5-upgrade.sql`](../prisma/manual/2026-12-12-v5-upgrade.sql)
3. [`prisma/manual/2026-12-12-v6-upgrade.sql`](../prisma/manual/2026-12-12-v6-upgrade.sql)
4. [`prisma/manual/2026-12-12-v7-upgrade.sql`](../prisma/manual/2026-12-12-v7-upgrade.sql)
5. [`prisma/manual/2026-12-16-v8-upgrade.sql`](../prisma/manual/2026-12-16-v8-upgrade.sql)
6. [`prisma/manual/2026-12-25-v9-upgrade.sql`](../prisma/manual/2026-12-25-v9-upgrade.sql)
7. [`prisma/manual/2026-12-25-v10-planner-upgrade.sql`](../prisma/manual/2026-12-25-v10-planner-upgrade.sql)

(As of 2026-12-25 all seven have been applied to production.)

**Or from a network that reaches Postgres on port 5432:**

```bash
npx prisma db push        # aborts on its own if anything would lose data
```

If you are moving to Supabase, run either against the new database instead.

## 2. Web Push keys

`.env` needs (already generated locally — copy the same values to your host):

```env
NEXT_PUBLIC_VAPID_PUBLIC_KEY="..."
VAPID_PRIVATE_KEY="..."          # secret
VAPID_SUBJECT="mailto:you@yourdomain.com"
CRON_SECRET="long-random-string"  # secret
```

Generate new ones any time with `npx web-push generate-vapid-keys`.
Changing keys invalidates existing subscriptions (users re-enable in Settings).

## 3. Reminder scheduler (cron-job.org, free)

Vercel's free plan runs cron only once a day, so use cron-job.org:

1. Sign up at https://cron-job.org → **Create cronjob**.
2. URL: `https://<your-domain>/api/cron/reminders`
3. Schedule: **every 5 minutes**.
4. **Advanced → Headers**: `Authorization: Bearer <CRON_SECRET>`
5. Save, then **Test run** — you should see `{"ok":true,...}`.

The endpoint sends: each habit's reminder at its time, a daily nudge at the
user's reminder time (if anything is left), and a Sunday 18:00 weekly-review
prompt. Each is sent at most once per day (deduplicated in `sent_reminders`).

## 4. Deploy (Vercel Hobby, free)

Add every variable from `.env` in **Project → Settings → Environment Variables**
(`NEXTAUTH_URL` / `NEXT_PUBLIC_APP_URL` = your production URL), then redeploy.

## 5. Try it

- Desktop Chrome/Edge: an **Install HabitFlow** card appears; or use the
  install icon in the address bar.
- Android Chrome: install card / “Add to Home screen”.
- iPhone (iOS 16.4+): Safari → Share → **Add to Home Screen**. Push works only
  from the installed app.
- Settings → **Enable push** → **Send test**.
- Service worker runs in production builds. To test it with `npm run dev`, set
  `NEXT_PUBLIC_ENABLE_SW_IN_DEV=1`.

## Icons

Regenerate all PNG icons from the artwork in the script:

```bash
node scripts/generate-icons.mjs
```
