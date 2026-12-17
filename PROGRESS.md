# SlowCubers progress

Resume rule: read `PLAN.md`, then the latest entry here, then continue the first unchecked item.
Worker runs are logged under `~/.claude/agent-runs/<date>/`.

## Status

- [x] P0 Foundation (2026-12-17, deployed timer-only)
- [ ] P1 Timer
- [ ] P2 Accounts
- [ ] P3 WCA
- [ ] P4 Leaderboards
- [ ] Gate 1 private beta (user)
- [ ] P5 Store
- [ ] P6 Community
- [ ] Gate 2 public launch (user)

## Blocked on the user (see USER-STEPS.md)

- Supabase prod + staging projects, Google OAuth client, Meta app, WCA OAuth app, Turnstile key.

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
