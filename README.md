# SlowCubers

Cubing community site for the Philippines and beyond: solve timer with official-style
scrambles, Ao5/Ao12/PB, leaderboards by country/region/city/school, WCA ID link, and
cube store listings (listings only, no checkout).

Live target: https://cubers.jimcan.net → `http://localhost:3007` (systemd user unit `slowcubers`).

## Status (Phase 0: foundation)

- `/` timer: cubing.js scrambles for all WCA events, hold-space or touch to start, +2/DNF,
  Ao5/Ao12/PB. Solves are kept in `localStorage` for now (Phase 1 rewrites it).
- Layout: bottom dock on phones (Timer, Stats, Ranks, Store, Me), left sidebar from 1024 px,
  offline banner, focus mode (`ui.focus`) that hides all navigation while timing.
- Skeleton pages: `/stats`, `/login` (Google and Facebook only), `/welcome`, `/u/[handle]`,
  `/me/settings`, `/me/wca`, `/me/data`, `/leaderboards`, `/leaderboards/official`, `/store`,
  `/store/new`, `/store/[id]`, `/store/[id]/edit`, `/store/mine`, `/mod`, `/admin`,
  `/privacy`, `/privacy/kids`, `/terms`, `/store-rules`, `/data-deletion`.
- Login required: `/me/*`, `/store/new`, `/store/mine`, `/store/[id]/edit`, `/mod` (mod or
  admin), `/admin` (admin). Others answer 404 for the wrong role.
- Old routes redirect (308): `/timer` → `/`, `/leaderboard` → `/leaderboards`,
  `/profile` → `/me/settings`.
- Search engines are blocked (`robots.txt`, `noindex` meta) until the public launch.

## Stack

SvelteKit 3 + Svelte 5 runes, Tailwind 4, daisyUI 5, `@lucide/svelte`, adapter-node, pnpm.
Imports use `#lib/*` with file extensions.

Themes: `slowcubers-light` (default) and `slowcubers-dark` (teal accent, Inter + JetBrains
Mono), plus cupcake, synthwave, forest and "System", picked with colour swatches.
To add one, list it in `src/app.css` and in `THEMES` in `src/lib/states/theme.svelte.ts`. The choice is saved in localStorage and applied
before first paint by the script in `src/app.html`. Toasts and the confirm dialog are daisyUI
components in `src/lib/components/`.

Scrambles come from [cubing.js](https://github.com/cubing/cubing.js) (MPL-2.0), used
unmodified as an npm dependency. Do not copy code from csTimer (GPL-3.0). The Rust TNoodle
port in `~/dev/projects/tnoodle-rs` is a separate project.

`vite.config.ts` sets `build.modulePreload: false`: Vite's preload helper reads `document`,
which crashes cubing.js's scramble worker chunks.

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
