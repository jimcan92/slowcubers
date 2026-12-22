# Timer UI Overhaul Implementation Plan

**Goal:** a csTimer/Twisty Timer-class timer screen, with import.
**Architecture:** keep the state machine, Dexie store, sync and scrambler. Add pure modules
(incremental stats, importer, share text) and rebuild the timer page from small components.
**Tech Stack:** SvelteKit 3, Svelte 5 runes, Tailwind 4, daisyUI 5, Dexie.
**Spec:** `docs/superpowers/specs/2026-12-22-timer-ui-overhaul-design.md`
**Execution:** inline, in this session.

## Global Constraints

- No code from csTimer (GPL) or Twisty Timer; only their file formats.
- axe: no serious violations in both SlowCubers themes. No new dependencies.

## Review Focus

- Import of the same file twice, or of a newer backup: only new solves are added.
- Several solves with the same second in csTimer: order kept.
- Quotes, semicolons and newlines inside Twisty Timer comments and Megaminx scrambles.
- Long scrambles (7x7, Megaminx) on a 360x640 phone: timer still visible.
- Stopping with several keys at once must not trigger a shortcut.

## Tasks

- [x] 1. `stats.ts`: `rollingAverage(results, n)`, `rollingMean(results, n)`; `sessionStats` and
      `pbHistory` built on them, `Stat.bestAt`, `SessionStats.series`. Tests: equal to
      `averageOf` on random data with DNFs; 10,000 solves well under 100 ms.
- [x] 2. `import.ts`: `parseImport(text, eventId)`, `importSolves(db, parsed)`. Tests for both formats.
- [x] 3. `share.ts`: `averageText`, `solveText`. Tests.
- [x] 4. Settings, hold time, dark default, `import` source in sync payload.
- [x] 5. Shell (rail, tabs, drawer) and timer page, `/solves`, dialogs, trend graph.
- [x] 6. Facebook preview image and tags, robots rule.
- [x] 7. e2e and axe updates, screenshots on desktop and phones, README, full test run.
