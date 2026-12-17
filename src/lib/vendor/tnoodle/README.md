# tnoodle-rs (vendored wasm build)

Source: https://github.com/jimcan92/tnoodle-rs, commit `3d75c48` (2026-12-17),
crate `crates/tnoodle-wasm`, built with `wasm-pack build --target web`.
License: AGPL-3.0-or-later (a port of TNoodle, AGPL-3.0, and tnoodle-lib, GPL-3.0). See
`/NOTICE` and `/LICENSE` at the repo root.

Files: `tnoodle_wasm.js` (wasm-bindgen glue), `tnoodle_wasm_bg.wasm`, `tnoodle_wasm.d.ts`.
Used only by `src/lib/timer/scrambler.worker.ts`, which passes the `?url` import of the
`.wasm` to `init()` so Vite hashes it and serves it from our own origin.

The two text files were run through Prettier and the `.js` got a `/* eslint-disable */`
and `// @ts-nocheck` header so `pnpm lint` and `pnpm check` pass; the code is otherwise unchanged.

## Refresh

    cd ~/dev/projects/tnoodle-rs/crates/tnoodle-wasm && wasm-pack build --target web
    cp pkg/tnoodle_wasm.js pkg/tnoodle_wasm_bg.wasm pkg/tnoodle_wasm.d.ts \
       ~/dev/projects/slowcubers/src/lib/vendor/tnoodle/
    cd ~/dev/projects/slowcubers
    sed -i '1i /* eslint-disable */\n// @ts-nocheck' src/lib/vendor/tnoodle/tnoodle_wasm.js
    pnpm exec prettier --write src/lib/vendor/tnoodle/

Then update the commit above, and run `pnpm test`, `pnpm build` and `pnpm test:e2e`.
