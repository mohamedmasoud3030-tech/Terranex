#!/usr/bin/env bash
# Runs scripts/perf/livestock-search-bench.sql against the disposable database
# the SQL suite leaves behind. See that file for what it measures.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DB="${TERRANEX_TEST_DB:-terranex_test}"
PGUSER="${PGUSER:-postgres}"
PGPASSWORD="${PGPASSWORD:-postgres}"
: "${PGHOST:=127.0.0.1}"
: "${PGPORT:=5432}"
export PGPASSWORD PGUSER PGHOST PGPORT

if ! command -v psql >/dev/null 2>&1; then
  echo "ERROR: psql is required. Run this inside the same environment as scripts/db-test.sh." >&2
  exit 2
fi

psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$ROOT/scripts/perf/livestock-search-bench.sql"
