# SlowCubers scheduled jobs (systemd user timers)

| Job | Script | When (Asia/Manila) | Limits |
|---|---|---|---|
| `slowcubers-wca-import` | `scripts/jobs/wca-import.ts` | daily 04:00 | MemoryMax 300M, Nice 10 |
| `slowcubers-purge` | `scripts/jobs/purge.ts` | daily 03:30 | MemoryMax 300M, Nice 10 |

Both read `~/.config/slowcubers/env` (needs `DATABASE_URL`). Install only once the production
database exists and migrations are applied.

## Install

    cp deploy/jobs/slowcubers-{wca-import,purge}.{service,timer} ~/.config/systemd/user/
    systemctl --user daemon-reload
    systemctl --user enable --now slowcubers-wca-import.timer slowcubers-purge.timer
    systemctl --user list-timers 'slowcubers-*'

## Run once / check

    systemctl --user start slowcubers-wca-import.service      # first import (~400 MB download)
    journalctl --user -u slowcubers-wca-import -n 50 --no-pager

The import keeps its run history in the `job_runs` table (last 50 per job). It skips an export it
already imported; force a re-import with:

    cd ~/dev/projects/slowcubers && node_modules/.bin/tsx scripts/jobs/wca-import.ts --force

The zip is downloaded to `~/.cache/slowcubers/wca/` (`WCA_WORK_DIR`) and deleted after each run.

## Remove

    systemctl --user disable --now slowcubers-wca-import.timer slowcubers-purge.timer
    rm ~/.config/systemd/user/slowcubers-{wca-import,purge}.{service,timer}
    systemctl --user daemon-reload
