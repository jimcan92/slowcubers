# SlowCubers build plan (working copy)

Source of truth: `docs/BUILD-PLAN.md` (converted from the Claude Doc
https://claude.ai/artifact/9bvyCarieeeHGJXAqUBoS8, rev 30, 2026-12-17; Bisaya).
This file records the manager's decisions on top of it. Progress lives in `PROGRESS.md`.

## How work runs

- Manager (Claude) plans, briefs workers, verifies, commits. Workers: Codex implements,
  dsh/Gemini review read-only. Claude subagents if those are unavailable.
- Every build/test run that starts Vite, Playwright or a server goes through
  `~/.local/bin/safe-build` (one heavy job at a time). No long-running dev servers.
- Commit locally after each phase (`feat(pN): ...`). No remote, no push.
- After a phase's tests pass: `~/.local/bin/safe-build pnpm redeploy`.
- Search engines stay blocked until Gate 2: `X-Robots-Tag: noindex, nofollow` on every
  response + `static/robots.txt` disallow all + `<meta name="robots" content="noindex">`.

## Decisions (manager)

1. **UI kit:** keep daisyUI 5 (the user's latest commit switched to it). Plan's "teal accent,
   Inter + JetBrains Mono" is applied as custom `slowcubers-light` / `slowcubers-dark`
   daisyUI themes; keep the existing curated extra themes in the picker, with "System".
   Fonts are self-hosted via `@fontsource-variable/*` (no Google Fonts requests: privacy).
2. **Routes follow the plan:** `/` is the timer. Old scaffold routes redirect:
   `/timer` → `/`, `/leaderboard` → `/leaderboards`, `/profile` → `/me/settings`.
3. **Database:** Drizzle ORM. One schema (`src/lib/server/db/schema.ts`) for Postgres.
   Driver chosen by `DATABASE_URL`: `pglite:<dir>` or `pglite:memory` → PGlite (dev, tests,
   e2e); `postgres://…` → postgres.js (Supabase pooler, `prepare: false`).
   Migrations: drizzle-kit generated SQL in `drizzle/`, applied by `scripts/migrate.ts`.
   RLS enabled on every table with no policies (plan rule) in a hand-written migration.
4. **No DB configured = timer-only mode.** Production runs without `DATABASE_URL` until the
   user creates Supabase. Then login/sync/ranks/store show "coming soon" and the timer works
   offline. This is what gets deployed until the user's accounts exist.
5. **Auth:** Better Auth (^1.6/1.7 like my other apps), Google + Facebook social providers,
   `genericOAuth` for WCA (claim only, never a login method), `disableImplicitLinking`,
   `allowDifferentEmails`, `allowUnlinkingAll: false`. Providers whose env vars are missing
   are hidden from `/login`.
6. **Test auth:** `TEST_AUTH=1` (refused when `NODE_ENV=production` and the server is not on
   a pglite DB) enables `POST /api/test/login` that creates a user+session directly. A mock
   WCA OAuth server (`tests/mocks/wca-mock.ts`) implements `/oauth/authorize`, `/oauth/token`,
   `/api/v0/me`; `WCA_BASE_URL` points to it in e2e.
7. **Turnstile:** when `TURNSTILE_SECRET` is unset, verification is skipped in dev/test only;
   in production a missing key disables the forms that need it (listings/reports/claims).
8. **Photos:** storage behind an interface: `local` (dev/test, `data/uploads/`) or `supabase`.
9. **Jobs:** `scripts/jobs/*.ts`, run by systemd user timers (units in `deploy/jobs/`,
   MemoryMax 300M, Nice 10). Timers are installed only after Supabase exists.
10. **CI:** no remote, so `scripts/ci.sh` runs lint, typecheck, unit (fast) and
    `scripts/ci.sh full` adds integration, e2e and axe. A git pre-commit hook is not forced.
11. **Lint:** eslint 10 flat config + eslint-plugin-svelte + prettier, like my other apps.
12. **PSGC:** seed from a small checked-in JSON of regions + provinces + cities/municipalities
    (fetched once into `data-seed/psgc.json` if reachable; otherwise a fixture subset for
    tests and a script the user can run later).
13. **Load test (k6) and ZAP** need tools not installed; if absent, use `autocannon`-style
    Node load script under safe-build with the same p95 / RSS targets, and record that k6/ZAP
    were substituted.
14. **Manual phone timer accuracy check (<0.02 s)** is the user's step at Gate 1; automated
    substitute: e2e measures timer drift against `performance.now()` with fake clocks.

## Phases (from the plan, adapted)

| Phase | Scope | Done when |
|---|---|---|
| P0 Foundation | deps, Drizzle schema for the whole data model + migrations, db factory, Better Auth (Google/FB, test login), design tokens, layout (bottom tabs on phone, sidebar on desktop), route skeleton, noindex, lint/typecheck/vitest, ci.sh | lint, typecheck, unit pass; test login works against PGlite |
| P1 Timer | timer state machine, WCA inspection (8/12 s warnings, +2, DNF), 0.3 s hold, sessions, Dexie/IndexedDB, Ao5/Ao12/…/PB, offline, `/stats`, a11y | timer unit+component+e2e+axe pass |
| P2 Accounts | `/welcome` onboarding, profiles, `/u/[handle]`, `/me/settings` (link/unlink, privacy, theme, sign out everywhere), solve sync API, privacy/terms pages, `/me/data` export + delete (fresh login, 7-day purge), FB deletion callback + `/data-deletion` | sync works; delete removes all test-user data |
| P3 WCA | claim via mock WCA OAuth, all conflict cases, unlink, `wca-import` job (streamed TSV, PH only) + fixture, `/leaderboards/official` with attribution | claim/unlink e2e; fixture import correct |
| P4 Leaderboards | scramble pool + HMAC tokens, ranked sync checks, auto-flags, rank views by scope/period, `/leaderboards`, video proofs, `/mod` queue, `/admin`, reports, appeals | unsigned solves never ranked; load p95 < 500 ms |
| Gate 1 | private beta — user action | |
| P5 Store | listings CRUD, 18+, photos (EXIF strip, WebP), Turnstile, first-3 moderation, transactions + ratings, reports | store e2e; reports reach queue |
| P6 Community | weekly post job (image + caption draft), share cards, launch checklist | weekly draft generated |
| Gate 2 | public launch — user action; remove noindex only then | |

## Feature ideas (owner requests, not started)

- **World records with video** (2026-12-23): live (PR 12). Next: videos for more events (`scripts/record-video.ts`),
  and refreshing linked members' own results through the WCA API.
- **Weekly challenge** (2026-12-23, postponed by the owner): same 5 scrambles for everyone, one attempt, Ao5 ranking.
- **Friends** (2026-12-23): add by handle, QR or link; both sides must accept. Each member picks what friends may see
  (PBs and averages, recent activity, solves); nothing is shared until they choose. No chat. Needs unfriend and block,
  request limits, stricter defaults for ages 13 to 17, and privacy page updates.
