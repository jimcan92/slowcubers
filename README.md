# SlowCubers

Cubing community site for the Philippines and beyond: solve timer with official-style
scrambles, Ao5/Ao12/PB, leaderboards by country/region/city/school, WCA ID link, and
cube store listings (listings only, no checkout).

Live target: https://cubers.jimcan.net → `http://localhost:3007` (systemd user unit `slowcubers`).

## Status (Phase 0: foundation)

- `/` timer: TNoodle scrambles (tnoodle-rs, wasm) for all WCA events, hold-space or touch to start,
  +2/DNF, Mo3 to Ao100, trend graph, Alt shortcuts. Solves are kept in IndexedDB.
- Import from csTimer ("Export to file") and Twisty Timer ("For backup" or one puzzle):
  `src/lib/timer/import.ts`. Ids are derived from the solve, so importing again adds only new ones.
- Layout: from 1024 px an icon rail, timer and right-hand session panel on one screen; on phones the timer
  with bottom tabs (Timer, Solves, Stats, Algs, More; `/more` leads to the rankings, the 3D cube and the account) and a header theme picker; no navigation drawer. Legal links
  are in Timer settings and non-timer page footers. While timing (`ui.focus`) everything else is hidden and
  the time glides to the middle of the screen. Store is not in the menu until it is
  ready (`src/lib/components/nav.ts`).
- 3D cube (`src/lib/cube3d/`, three.js, loaded only when a cube is shown): plays the algorithms in the case
  dialog of `/algs`, and has its own page `/cube` with scramble and solve.
- Link previews (Facebook): tags in `src/app.html`, image `static/og.png`.
- Skeleton pages: `/stats`, `/login` (Google and Facebook only), `/welcome`, `/u/[handle]`,
  `/me/profile`, `/me/wca`, `/me/privacy`, `/me/theme`, `/me/login`, `/me/data`,
  `/leaderboards/official` (Philippines, `?scope=world`),
  `/leaderboards/records`, `/store`,
  `/store/new`, `/store/[id]`, `/store/[id]/edit`, `/store/mine`, `/mod`, `/admin`,
  `/privacy`, `/privacy/kids`, `/terms`, `/store-rules`, `/data-deletion`.
- Login required: `/me/*`, `/store/new`, `/store/mine`, `/store/[id]/edit`, `/mod` (mod or
  admin), `/admin` (admin). Others answer 404 for the wrong role.
- Old routes redirect (308): `/timer` → `/`, `/leaderboard` → `/leaderboards/official`,
  `/profile` → `/more`. `/me` and `/me/settings` redirect (307) to `/more`, which has a card for each
  account page. `/leaderboards` redirects (307) to `/leaderboards/official` until the
  practice leaderboards exist.
- Search engines are blocked (`robots.txt`, `noindex` meta) until the public launch.

## Stack

SvelteKit 3 + Svelte 5 runes, Tailwind 4, daisyUI 5, `@lucide/svelte`, adapter-node, pnpm.
Imports use `#lib/*` with file extensions.

Themes: `slowcubers-dark` (default) and `slowcubers-light` (teal accent, Inter + JetBrains
Mono), plus cupcake, synthwave, forest and "System", picked with colour swatches.
To add one, list it in `src/app.css` and in `THEMES` in `src/lib/states/theme.svelte.ts`. The choice is saved in localStorage and applied
before first paint by the script in `src/app.html`. Toasts and the confirm dialog are daisyUI
components in `src/lib/components/`.

Scrambles and the scramble preview come from [tnoodle-rs](https://github.com/jimcan92/tnoodle-rs),
a Rust port of the WCA's [TNoodle](https://github.com/thewca/tnoodle), compiled to wasm and
installed as the package `@jimcan92/tnoodle-rs`, currently from the tnoodle-rs GitHub release tarball
(v0.1.1; switch to the npm registry version once it is published there). It runs in a module worker
(`src/lib/timer/scrambler.worker.ts`), so the UI never blocks; `src/lib/timer/scrambler.ts` is
the client. Event ids map to tnoodle keys in `src/lib/timer/events.ts`.
Do not copy code from csTimer (GPL-3.0).

`vite.config.ts` keeps `build.modulePreload: false` (Vite's preload helper reads `document`,
which crashes worker chunks that share it).

## License

SlowCubers is free software under the GNU Affero General Public License v3.0 or later
(AGPL-3.0-or-later, see `LICENSE`). If you run a modified version for others, you must
offer them its source. Source: https://github.com/jimcan92/slowcubers.

Credits (see `NOTICE`): tnoodle-rs (AGPL-3.0-or-later), a port of TNoodle (AGPL-3.0) and
tnoodle-lib (GPL-3.0) by Jeremy Fleischman, Chen Shuang, Gregor Billing, Clément Gallet,
Lucas Garron, Levi Gibson, Luis J. Iáñez and the WCA Software Team. Unofficial; not
endorsed by the WCA.

## Commands

    pnpm check
    pnpm test                                  # stats math (node --test)
    ~/.local/bin/safe-build pnpm build         # never a bare build on this server
    ~/.local/bin/safe-build pnpm redeploy      # install, check, test, build, restart

Avoid leaving `pnpm dev` running on the server: RAM is tight.

## Service

`deploy/slowcubers.service` (user unit) and `deploy/memory.conf` (MemoryHigh 160M,
MemoryMax 256M; Node heap capped at 128 MB). Install steps are at the top of the unit file.

    journalctl --user -u slowcubers -f
