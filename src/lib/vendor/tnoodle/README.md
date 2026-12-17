# tnoodle-rs (vendored wasm build)

Source: https://github.com/jimcan92/tnoodle-rs, release **v0.1.0** (commit `e357a9e`, 2026-12-17),
crate `crates/tnoodle-wasm`, built with `wasm-pack build --target web` (same files as the
`tnoodle-wasm-web-v0.1.0.tar.gz` release asset).
License: AGPL-3.0-or-later (a port of TNoodle, AGPL-3.0, and tnoodle-lib, GPL-3.0). See
`/NOTICE` and `/LICENSE` at the repo root.

Files: `tnoodle_wasm.js` (wasm-bindgen glue), `tnoodle_wasm_bg.wasm`, `tnoodle_wasm.d.ts`.
Used only by `src/lib/timer/scrambler.worker.ts`, which passes the `?url` import of the
`.wasm` to `init()` so Vite hashes it and serves it from our own origin.

The two text files were run through Prettier and the `.js` got a `/* eslint-disable */`
and `// @ts-nocheck` header so `pnpm lint` and `pnpm check` pass; the code is otherwise unchanged.

## Refresh

Download `tnoodle-wasm-web-<version>.tar.gz` from the tnoodle-rs releases (or build it there with
`scripts/sb wasm-pack build crates/tnoodle-wasm --target web --release`), then from this repo's root:

    cp <unpacked>/tnoodle_wasm.js <unpacked>/tnoodle_wasm_bg.wasm <unpacked>/tnoodle_wasm.d.ts \
       src/lib/vendor/tnoodle/
    sed -i '1i /* eslint-disable */\n// @ts-nocheck' src/lib/vendor/tnoodle/tnoodle_wasm.js
    pnpm exec prettier --write src/lib/vendor/tnoodle/

Then update the version above, and run `pnpm test`, `pnpm build` and `pnpm test:e2e`.
