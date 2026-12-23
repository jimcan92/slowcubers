#!/usr/bin/env bash
# Verified pg_dump of the SlowCubers database (schemas public and drizzle), 14 days kept.
# Usage: DATABASE_URL=postgres://... scripts/jobs/backup.sh
# Optional: BACKUP_DIR (default ~/backups/slowcubers), PG_CLIENT_DIR (PostgreSQL 17 client prefix).
# Runs from the installed copy ~/.local/bin/slowcubers-backup; see deploy/jobs/README.md.
set -euo pipefail
umask 077

KEEP_DAYS=14
REQUIRED_TABLES=(solves profiles)
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/slowcubers}"
PG_CLIENT_DIR="${PG_CLIENT_DIR:-$HOME/.local/opt/postgresql-client-17}"

die() {
	echo "backup: $*" >&2
	exit 1
}

pg() {
	local tool="$1"
	shift
	LD_LIBRARY_PATH="$PG_CLIENT_DIR/usr/lib/x86_64-linux-gnu" \
		"$PG_CLIENT_DIR/usr/lib/postgresql/17/bin/$tool" "$@"
}

[[ -n "${DATABASE_URL:-}" ]] || die "DATABASE_URL is not set"
command -v node >/dev/null || die "node is not on PATH"
pg pg_dump --version >/dev/null || die "no working pg_dump 17 under $PG_CLIENT_DIR"

# Errors never print the URL: it holds the password.
parse_url() {
	node -e '
		try {
			const u = new URL(process.env.DATABASE_URL);
			if (!/^postgres(ql)?:$/.test(u.protocol)) throw 0;
			// 6543 is the transaction pooler; pg_dump needs session mode, on 5432 of the same host.
			const port = !u.port || u.port === "6543" ? "5432" : u.port;
			const parts = [
				u.hostname.replace(/^\[|\]$/g, ""), port, decodeURIComponent(u.username),
				decodeURIComponent(u.password), decodeURIComponent(u.pathname.slice(1))
			];
			if (parts.some((p) => !p || p.includes("\0"))) throw 0;
			process.stdout.write(parts.join("\0") + "\0");
		} catch {
			process.exit(1);
		}'
}
mapfile -d '' -t conn < <(parse_url)
[[ ${#conn[@]} -eq 5 ]] ||
	die "DATABASE_URL must be postgres://user:password@host[:port]/database"
export PGHOST="${conn[0]}" PGPORT="${conn[1]}" PGUSER="${conn[2]}" PGPASSWORD="${conn[3]}"
export PGDATABASE="${conn[4]}" PGSSLMODE=require PGCONNECT_TIMEOUT=30
unset DATABASE_URL conn

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
exec 9<"$BACKUP_DIR"
flock -n 9 || die "another backup is running"

# Fixed name: a partial file left by a hard kill is overwritten by the next run.
tmp="$BACKUP_DIR/.slowcubers-backup.partial"
trap 'rm -f -- "$tmp"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

rm -f -- "$tmp"
pg pg_dump --no-password --format=custom --no-owner --no-privileges \
	--schema=public --schema=drizzle --file="$tmp" || die "pg_dump failed"

toc="$(pg pg_restore --list "$tmp")" || die "the dump is not readable"
for table in "${REQUIRED_TABLES[@]}"; do
	grep -q " TABLE DATA public $table " <<<"$toc" || die "the dump has no data entry for $table"
done

file="$BACKUP_DIR/slowcubers-$(date +%Y%m%d-%H%M%S).dump"
mv -- "$tmp" "$file"

find "$BACKUP_DIR/" -maxdepth 1 -type f -name 'slowcubers-*.dump' \
	-mmin "+$((KEEP_DAYS * 24 * 60))" -delete

echo "backup: $file ($(stat -c %s -- "$file") bytes)"
