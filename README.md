# SlowCubers

Cubing community site for the Philippines and beyond: solve timer with official-style
scrambles, Ao5/Ao12/PB, leaderboards by country/region/city/school, WCA ID link, and
cube store listings (listings only, no checkout).

Live target: https://cubers.jimcan.net → `http://localhost:3007` (systemd user unit `slowcubers`).

## Status (skeleton)

- `/` landing page
- `/timer` working timer: cubing.js scrambles for all WCA events, hold-space or touch to
  start, +2/DNF, Ao5/Ao12/PB and best averages. Solves are kept in `localStorage` only.
- `/leaderboard`, `/profile`, `/store` placeholders. No accounts and no database yet.

## Stack

SvelteKit 3 + Svelte 5 runes, Tailwind 4, daisyUI 5, `@lucide/svelte`, adapter-node, pnpm.
Imports use `#lib/*` with file extensions.

Themes: a curated set (light, dark, cupcake, synthwave, forest, plus "System") picked in the
header with colour swatches. To add one, list it in `@plugin 'daisyui'` in `src/app.css` and in
`THEMES` in `src/lib/states/theme.svelte.ts`. The choice is saved in localStorage and applied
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
