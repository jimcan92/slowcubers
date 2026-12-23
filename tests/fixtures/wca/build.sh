#!/usr/bin/env bash
# Zips the fixture WCA export (same entry names as the real v2.0.2 TSV export).
# Usage: tests/fixtures/wca/build.sh <out.zip> [source dir]
set -euo pipefail
out="$(realpath -m "$1")"
src="${2:-$(dirname "$(realpath "$0")")}"
mkdir -p "$(dirname "$out")"
rm -f "$out"
cd "$src"
python3 -I -m zipfile -c "$out" metadata.json WCA_export_persons.tsv \
	WCA_export_countries.tsv WCA_export_continents.tsv \
	WCA_export_ranks_single.tsv WCA_export_ranks_average.tsv
