#!/usr/bin/env bash
# Build and restart. Run through the build queue:
#   ~/.local/bin/safe-build pnpm redeploy
# Works with or without DATABASE_URL (no DB = timer-only mode; nothing to migrate).
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm install --frozen-lockfile
pnpm lint
pnpm check
pnpm test
pnpm build
ENV_FILE="${SLOWCUBERS_ENV:-$HOME/.config/slowcubers/env}"
if [[ -f "$ENV_FILE" ]] && grep -qE '^DATABASE_URL=.+' "$ENV_FILE"; then
	(set -a; . "$ENV_FILE"; set +a; pnpm db:migrate)
fi
systemctl --user restart slowcubers
sleep 2
curl -fsS -o /dev/null -w 'slowcubers: HTTP %{http_code}\n' http://127.0.0.1:3007/
curl -fsS http://127.0.0.1:3007/api/health && echo
