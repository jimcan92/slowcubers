# SlowCubers progress

Resume rule: read `PLAN.md`, then the latest entry here, then continue the first unchecked item.
Worker runs are logged under `~/.claude/agent-runs/<date>/`.

## Status

- [x] P0 Foundation (2026-12-17, deployed timer-only)
- [x] P1 Timer (2026-12-17)
- [x] P2 Accounts (2026-12-17; security review by gemini pending/slow)
- [x] P3 WCA (2026-12-17, deployed)
- [ ] P4 Leaderboards
- [ ] Gate 1 private beta (user)
- [ ] P5 Store
- [ ] P6 Community
- [ ] Gate 2 public launch (user)

## Blocked on the user (see USER-STEPS.md)

- ~~Supabase~~ DONE by manager at user request 2026-12-17: project `slowcubers` (ap-southeast-1, free).
  Free plan allows 2 projects and aaccup uses one, so NO staging project: staging/load tests use local PGlite.
  App role `slowcubers_app` (owns tables -> bypasses RLS); DATABASE_URL in ~/.config/slowcubers/env (aws-1 pooler 6543).
  Migrations NOT yet applied. Storage service key not available via MCP (user step, needed in P5).
- Google OAuth client, Meta app, WCA OAuth app, Turnstile key.

## Log

- 2026-12-17: plan copied to `docs/BUILD-PLAN.md`; PLAN.md written. Starting P0.
- 2026-12-17 P0 done. Codex rate-limited (until 18:05) -> Claude subagents claude-backend + claude-frontend.
  Verified by manager: check 0/0, lint pass, unit+component 30/30, integration 14/14, Playwright 129/129
  (3 device projects, axe light+dark). Deployed: CSP, noindex header, /api/health db=off, RSS ~86 MB.
  Notes for later phases:
  - SvelteKit 3: never use $env/dynamic/*; server env via src/lib/server/env.ts (proxy over process.env).
    Handle from @sveltejs/kit/hooks; building from $app/env.
  - getDb()/getAuth() are async. Test login: POST /api/test/login (TEST_AUTH=1 + pglite only).
  - e2e server port 4317 (4173 is used by another app). Run Playwright only via safe-build.
  - safe-build builds in .build.* temp dirs: ignored by prettier/eslint/git.
  - listing_photos.order column is named position.
- 2026-12-17 ~14:05: P1 timer (claude-frontend-timer, brief .briefs/p1-timer.md) and P2 accounts server
  (claude-backend-accounts, brief .briefs/p2-accounts.md) running in parallel on disjoint files.
  After both: manager wires client sync (timer Dexie -> /api/solves/sync), runs build + Playwright, commits.
  data-seed/psgc.json added (1732 PSGC rows).
- 2026-12-17 14:25: !! Next redeploy enables DB mode and runs db:migrate on Supabase. Only redeploy after P2 is
  verified and committed. P1 e2e: 15 failures sent back to claude-frontend-timer (logs .briefs/p1-e2e-*.log).
- 2026-12-17 ~14:45: P2 server done (claude-backend-accounts): int 54/54, unit 131/131. Manager applied config fixes:
  /data/ ignore anchors (me/data page was being ignored by git!), kit csrf trustedOrigins ['*'] + hooks isCrossSiteForm,
  removed /u/someone from public route test. Running: P1 e2e rerun (.briefs/p1-e2e-run2.log), client sync glue
  (claude-frontend-timer), dsh-security read-only review (.briefs/p2-security-run.log). Then: full e2e, commit P1+P2,
  migrate Supabase, redeploy (DB mode).
- 2026-12-17 ~15:30: P1+P2 verified by manager: check 0/0, lint ok, unit+component 150/150, int 54/54,
  Playwright 204 passed + sync 30/30 (repeat 2). Manager fixes: SW caches /__data.json (offline 500), welcome/settings
  inputs bound to local state (values reset on data refresh), html scroll-padding for dock (WCAG 2.4.11),
  server accepts timeMs 0 only for DNF, test fixes (notice toast, WCA truncation). Known gap: no pull tombstones.
- 2026-12-17 ~15:50: DEPLOYED P1+P2 in DB mode: migrations 0000-0003 applied on Supabase (26 tables, RLS on all,
  17 events, 1732 places, owner slowcubers_app). Supabase security advisor: only INFO rls_enabled_no_policy (intended).
  /api/health db=up, RSS ~89 MB. Login still hidden (no Google/FB keys yet).
  P3 WCA started: claude-backend-wca (.briefs/p3-wca.md). WCA redirect URI changes to /me/wca/callback.
  Gemini security review of P2 still running (rate-limited free tier).
- 2026-12-17 14:58: server OOM (a 7.2 GB "MainThread" process, likely the Gemini CLI review) killed all sessions mid-P3.
  Resumed 15:07. Gemini (free-tier quota) and dsh (no balance) unavailable; Codex limited until ~18:05.
- 2026-12-17 ~15:40: P3 finished by Claude subagent claude-backend-wca (continuation): fixed accounts.int public-keys
  allowlist, optional export_version/export_format_version in export metadata, guard that fails an import with 0 PH
  persons, dispute success alert hidden after reload (app bug), e2e import call CSRF 403 (test bug).
  Manager verified: test:int 78/78, full e2e 226 passed / 2 skipped. Commit 26c75e9, pushed, redeployed:
  migration 0004 applied on Supabase, health db=up RSS ~88 MB.
  NOT done: deploy/jobs timers not installed (first real WCA import should be watched manually: memory, file names);
  WCA OAuth app keys still a user step; security review of P2/P3 still pending (Gemini/dsh unavailable).
- 2026-12-17: cubing.js replaced by vendored tnoodle-rs wasm (3d75c48) in a module worker for scrambles + preview SVG (src/lib/timer/scrambler*.ts, src/lib/vendor/tnoodle/); next scramble prefetched while solving; SlowCubers now AGPL-3.0-or-later (LICENSE, NOTICE, footer source link). check/lint/test 187/build/e2e 230 passed+4 skipped. Not committed or deployed.
- 2026-12-22: timer UI overhaul (docs/superpowers/specs/2026-12-22-timer-ui-overhaul-design.md): new desktop and
  phone layout, solve/average details with copy, csTimer and Twisty Timer import, faster stats, dark default,
  Facebook link preview. NOT deployed yet. To check after deploy: Facebook Sharing Debugger, real export files.
- 2026-12-22: PWA + sync (branch feat/pwa-offline-sync; Codex rate-limited until Dec 27, so claude-frontend/backend-slowcubers):
  manifest, icons, "Install app" in Timer settings, offline reload of / and /stats, delete tombstones (migration 0005,
  table solve_deletions), sync resumes at once on reconnect. Verified by manager: check 0/0, lint ok, unit+component 270/270,
  int 85/85, e2e 379 passed / 5 skipped. NOT deployed; migration 0005 not applied on Supabase. Not checked: real phone install.
  Known gaps: session names do not sync ("Synced session" on other devices); tombstones are not in the data export.
- 2026-12-22 (later): login is live (Google + Facebook keys in ~/.config/slowcubers/env, service restarted, old code).
  Facebook app is Unpublished (admins/testers only). The Google client sits in the "Jimcan's Crew" project, so that name shows
  on Google's screen; the user left it for now. WCA OAuth app created; its keys are in the env file and WCA accepts them (active after the next restart).
  Local solves are now one Dexie database per account (src/lib/timer/accounts.ts); sync requests carry x-slowcubers-user, 409 on
  mismatch. Verified by manager: check 0/0, lint ok, unit+component 287/287, int 86/86, e2e 381 passed / 5 skipped / 1 failed.
  The failure (pixel7, 667x300: scramble overlaps the time) is older: 1 in 20 runs both on main and here. Deployed 2026-12-22 22:37 (migration 0005 applied, offline checked live).
- 2026-12-22 (later): fixed the 90 s outage on every restart: the Postgres pool was never closed, so the old process hung until
  systemd killed it. `getDb()` now closes it on adapter-node's `sveltekit:shutdown`.
- 2026-12-22 (later): UI review and PWA update fix. Cloudflare keeps `/service-worker.js` for 4 h, so browsers stayed on the old
  worker after a deploy; it is now registered as `/service-worker.js?v=<version>` (`registerWorker()`). Settings links WCA ID, Your data,
  the public profile, Install app and an ordinary Log out; only the clicked login button loads; checkbox rows wrap on phones; the
  scramble can no longer overlap the time on a phone on its side. Verified by manager: check 0/0, lint ok, unit+component 295/295,
  int 87/87, e2e 406 passed / 5 skipped / 0 failed.
