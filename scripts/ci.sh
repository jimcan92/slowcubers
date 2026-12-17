#!/usr/bin/env bash
# Local CI (no remote).  bash scripts/ci.sh        -> lint, typecheck, unit + component
#                        bash scripts/ci.sh full   -> also integration and e2e
# `full` builds and starts a server: run it only through the build queue:
#   ~/.local/bin/safe-build pnpm ci full
set -euo pipefail
cd "$(dirname "$0")/.."

pnpm lint
pnpm check
pnpm test

if [[ "${1:-}" == "full" ]]; then
	pnpm test:int
	echo "e2e builds and starts a server: this must run under ~/.local/bin/safe-build" >&2
	pnpm build
	pnpm test:e2e
fi
