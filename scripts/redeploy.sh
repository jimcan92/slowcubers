#!/usr/bin/env bash
# Build and restart. Run through the build queue:
#   ~/.local/bin/safe-build pnpm redeploy
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
systemctl --user restart slowcubers
sleep 2
curl -fsS -o /dev/null -w 'slowcubers: HTTP %{http_code}\n' http://127.0.0.1:3007/
