# SlowCubers scheduled jobs (systemd user timers)

| Job | Script | When (Asia/Manila) | Limits |
|---|---|---|---|
| `slowcubers-wca-import` | `scripts/jobs/wca-import.ts` | daily 04:00 | MemoryMax 300M, Nice 10 |
| `slowcubers-backup` | `scripts/jobs/backup.sh` (installed copy) | daily 03:00 | MemoryMax 300M, Nice 10 |
| `slowcubers-purge` | `scripts/jobs/purge.ts` | daily 03:30 | MemoryMax 300M, Nice 10 |

All read `~/.config/slowcubers/env` (needs `DATABASE_URL`). Install only once the production
database exists and migrations are applied.

## Install

    install -D -m 755 scripts/jobs/backup.sh ~/.local/bin/slowcubers-backup
    cp deploy/jobs/slowcubers-{wca-import,purge,backup}.{service,timer} ~/.config/systemd/user/
    systemctl --user daemon-reload
    systemctl --user enable --now slowcubers-{wca-import,purge,backup}.timer
    systemctl --user list-timers 'slowcubers-*'

The backup runs from `~/.local/bin/slowcubers-backup`, so it does not depend on the branch that is
checked out. Repeat the `install` line after changing `scripts/jobs/backup.sh`.

### PostgreSQL 17 client without sudo

`pg_dump` must be at least as new as the server (17). Download the `postgresql-client-17` and
`libpq5` packages for this Ubuntu release from <https://apt.postgresql.org/pub/repos/apt/pool/main/p/>
(folders `postgresql-17` and `postgresql-18` or newer for `libpq5`) and unpack them, nothing is
installed system-wide:

    for deb in postgresql-client-17_*.deb libpq5_*.deb; do
        dpkg-deb -x "$deb" ~/.local/opt/postgresql-client-17
    done

Set `PG_CLIENT_DIR` if the prefix is somewhere else.

## Run once / check

    systemctl --user start slowcubers-wca-import.service      # first import (~400 MB download)
    journalctl --user -u slowcubers-wca-import -n 50 --no-pager

    systemctl --user start slowcubers-backup.service          # prints the file name and size
    journalctl --user -u slowcubers-backup -n 20 --no-pager

The import keeps its run history in the `job_runs` table (last 50 per job). It skips an export it
already imported; force a re-import with:

    cd ~/dev/projects/slowcubers && node_modules/.bin/tsx scripts/jobs/wca-import.ts --force

The zip is downloaded to `~/.cache/slowcubers/wca/` (`WCA_WORK_DIR`) and deleted after each run.

## Restore a backup

Backups are `~/backups/slowcubers/slowcubers-YYYYmmdd-HHMMSS.dump` (schemas `public` and `drizzle`,
14 days kept). Restore into a **new, empty** database, never over the live one. Use a session-mode
connection (port 5432). The dump creates the `public` schema itself, so drop the empty one first;
without `CASCADE` this fails if the database is not empty.

    P=~/.local/opt/postgresql-client-17
    export LD_LIBRARY_PATH=$P/usr/lib/x86_64-linux-gnu PATH=$P/usr/lib/postgresql/17/bin:$PATH
    export PGHOST=... PGPORT=5432 PGUSER=... PGDATABASE=... PGSSLMODE=require
    read -rs PGPASSWORD && export PGPASSWORD
    psql -v ON_ERROR_STOP=1 -c 'drop schema public'
    pg_restore --no-owner --no-privileges --single-transaction --exit-on-error \
        -d "$PGDATABASE" ~/backups/slowcubers/slowcubers-YYYYmmdd-HHMMSS.dump
    psql -c 'select count(*) from solves' -c 'select count(*) from profiles'

If the site is moved to the restored database, run `slowcubers-purge` right away: the backup can
hold accounts that were deleted after it was made.

## Remove

    systemctl --user disable --now slowcubers-{wca-import,purge,backup}.timer
    rm ~/.config/systemd/user/slowcubers-{wca-import,purge,backup}.{service,timer} ~/.local/bin/slowcubers-backup
    systemctl --user daemon-reload
