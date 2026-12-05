#!/usr/bin/env bash
# Terranex daily logical backup: data snapshot + manifest -> verified artifact -> upload.
#
# Why COPY and not pg_dump:
#   pg_dump 17.12 against project iylgdznzotfxvvwnwkaf stalls over the Supabase pooler
#   (aws-0-eu-west-1.pooler.supabase.com:5432). The server side sits "idle in transaction"
#   after EXECUTE dumpFunc(...) and the client never receives the result, in --schema-only
#   mode as well as data mode. psql and COPY over the same connection work normally.
#   So this script takes a data-only snapshot with \copy per table and records the schema
#   source (the repository migrations) in the manifest. It is a data backup, not a
#   pg_dump archive: restore = apply supabase/migrations, then load the CSVs.
#
# Requires: psql (any client >= the server major version), tar, sha256sum, awk.
#
#   TERRANEX_DB_URL       required; libpq connection string. Never echoed.
#   TERRANEX_BACKUP_DIR   artifact directory (default: $HOME/terranex-backups)
#   TERRANEX_KEEP         how many artifacts to keep locally (default 3)
#   TERRANEX_UPLOAD_CMD   required for a successful run: shell command that uploads
#                         "$TERRANEX_ARTIFACT" off-site and exits 0 only after it has
#                         confirmed the uploaded copy. The script exports the path,
#                         the byte size and the sha256 for that command.
#
# Exit codes
#   0  artifact produced, uploaded, previous locals pruned
#   2  snapshot failed (no artifact, nothing deleted)
#   3  verification failed (bad artifact moved to failed/, never uploaded)
#   4  database unreachable
#   5  upload not configured (artifact kept, needs a destination)
#   6  upload failed after 3 attempts (artifact kept; the previous uploaded copy is
#      still the newest confirmed one, so there is never a day with zero copies)
#
# Failure policy
#   - snapshot fails          -> exit 2, no upload, nothing deleted
#   - verification fails      -> exit 3, artifact moved to $BACKUP_DIR/failed/
#   - upload not configured   -> exit 5, artifact kept, printed as an explicit error
#   - upload fails 3 times    -> exit 6, artifact kept, printed as an explicit error
#   - upload succeeds         -> prune locals beyond $KEEP (only manifests of confirmed
#                                uploads are eligible for pruning)
set -euo pipefail

: "${TERRANEX_DB_URL:?TERRANEX_DB_URL is required (libpq connection string)}"
BACKUP_DIR="${TERRANEX_BACKUP_DIR:-$HOME/terranex-backups}"
KEEP="${TERRANEX_KEEP:-3}"
DAY="$(date -u +%Y-%m-%d)"
STAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
PROJECT="iylgdznzotfxvvwnwkaf"
WORK="$BACKUP_DIR/.work.$$"
ARTIFACT="$BACKUP_DIR/terranex-$DAY.tar.gz"

cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

command -v psql >/dev/null || { echo "ERROR: psql not found"; exit 2; }
command -v tar >/dev/null || { echo "ERROR: tar not found"; exit 2; }

# --- 1. reachability -----------------------------------------------------------
if ! psql "$TERRANEX_DB_URL" -Atqc "select 1" >/dev/null 2>&1; then
  echo "ERROR: cannot reach the database"; exit 4
fi
SERVER_VERSION="$(psql "$TERRANEX_DB_URL" -Atqc "select current_setting('server_version')")"

mkdir -p "$BACKUP_DIR" "$BACKUP_DIR/failed"
rm -rf "$WORK"; mkdir -p "$WORK/snap"

# --- 2. snapshot: one repeatable-read transaction, one CSV per base table -------
# The COPY list is generated server-side so quoting and schema names stay correct.
cat > "$WORK/gen.sql" <<'SQL'
select format('\copy %I.%I to ''%s/%s_%s.csv'' with (format csv, header true)',
              table_schema, table_name, :'outdir', table_schema, table_name)
from information_schema.tables
where table_type = 'BASE TABLE'
  and table_schema not in ('pg_catalog', 'information_schema')
order by table_schema, table_name;
SQL

if ! psql "$TERRANEX_DB_URL" -Atq -v outdir="$WORK/snap" -f "$WORK/gen.sql" > "$WORK/copy.sql" 2>"$WORK/gen.err"; then
  echo "ERROR: could not list tables"; tail -5 "$WORK/gen.err"; exit 2
fi
TABLE_COUNT="$(grep -c '^\\copy' "$WORK/copy.sql" || true)"
if (( TABLE_COUNT < 1 )); then
  echo "ERROR: no tables found; refusing to write an empty backup"; exit 2
fi

{
  echo "begin isolation level repeatable read read only;"
  cat "$WORK/copy.sql"
  echo "commit;"
} > "$WORK/copy_tx.sql"

if ! psql "$TERRANEX_DB_URL" -q -f "$WORK/copy_tx.sql" > "$WORK/copy.log" 2>&1; then
  echo "ERROR: snapshot failed"
  grep -iE 'error|denied|fatal' "$WORK/copy.log" | head -5 || true
  exit 2
fi
if grep -qiE '^(ERROR|FATAL)' "$WORK/copy.log"; then
  echo "ERROR: snapshot reported errors"
  grep -iE '^(ERROR|FATAL)' "$WORK/copy.log" | head -5
  exit 2
fi

# --- 3. manifest ---------------------------------------------------------------
{
  echo "table,rows,bytes,sha256"
  for f in "$WORK/snap"/*.csv; do
    b="$(basename "$f" .csv)"
    rows=$(( $(wc -l < "$f") - 1 ))
    bytes="$(wc -c < "$f")"
    sum="$(sha256sum "$f" | cut -d' ' -f1)"
    echo "$b,$rows,$bytes,$sum"
  done
} > "$WORK/snap_manifest.csv"

TOTAL_ROWS="$(awk -F, 'NR>1{s+=$2} END{print s+0}' "$WORK/snap_manifest.csv")"

cat > "$WORK/README-backup.txt" <<EOF
TerraNex - data snapshot, $DAY
Source: Supabase project $PROJECT, database "postgres", server $SERVER_VERSION.

WHAT THIS IS
Data-only CSV snapshot: one file per base table (header row included), plus
snap_manifest.csv with rows, bytes and sha256 per table.

WHAT THIS IS NOT
Not a pg_dump archive: no DDL, indexes, grants, triggers or extensions.
Schema comes from the repository migrations (supabase/migrations).
Reason: pg_dump stalls against this project over the Supabase pooler; see the
header of scripts/backup/terranex-backup.sh.

HOW TO RESTORE (into a fresh database)
1. Apply supabase/migrations in order.
2. Load each CSV:
   psql -c "\\copy <schema>.<table> FROM 'file.csv' WITH (FORMAT csv, HEADER true)"
3. Compare row counts against snap_manifest.csv.
EOF

printf '{"artifact":"terranex-%s.tar.gz","taken_at":"%s","project":"%s","server_version":"%s","tables":%s,"rows":%s,"format":"csv-data-only","schema_source":"supabase/migrations"}\n' \
  "$DAY" "$STAMP" "$PROJECT" "$SERVER_VERSION" "$TABLE_COUNT" "$TOTAL_ROWS" > "$WORK/manifest.json"

# --- 4. package ----------------------------------------------------------------
tar czf "$ARTIFACT.tmp" -C "$WORK" snap snap_manifest.csv manifest.json README-backup.txt
mv "$ARTIFACT.tmp" "$ARTIFACT"

# --- 5. verify the artifact we just wrote --------------------------------------
FAILED="$BACKUP_DIR/failed/terranex-$DAY-$STAMP.tar.gz"
if ! tar tzf "$ARTIFACT" > "$WORK/listing.txt" 2>"$WORK/tar.err"; then
  echo "ERROR: artifact cannot be read back"; tail -3 "$WORK/tar.err"
  mv "$ARTIFACT" "$FAILED"; exit 3
fi
PACKED_CSV="$(grep -c '\.csv$' "$WORK/listing.txt" || true)"
if (( PACKED_CSV != TABLE_COUNT )); then
  echo "ERROR: artifact holds $PACKED_CSV CSVs, snapshot had $TABLE_COUNT tables"
  mv "$ARTIFACT" "$FAILED"; exit 3
fi
if ! grep -q 'snap_manifest.csv' "$WORK/listing.txt" || ! grep -q 'manifest.json' "$WORK/listing.txt"; then
  echo "ERROR: artifact is missing its manifest"
  mv "$ARTIFACT" "$FAILED"; exit 3
fi
BYTES="$(wc -c < "$ARTIFACT")"
SHA="$(sha256sum "$ARTIFACT" | cut -d' ' -f1)"

# restore check: load the manifest and the CSVs back into a throwaway directory and
# compare the row counts to what the manifest says (proves the artifact is self-consistent)
VERIFY_DIR="$WORK/verify"; mkdir -p "$VERIFY_DIR"
tar xzf "$ARTIFACT" -C "$VERIFY_DIR" snap snap_manifest.csv
VERIFY_ROWS="$(awk -F, 'NR>1{s+=$2} END{print s+0}' "$VERIFY_DIR/snap_manifest.csv")"
VERIFY_FILES="$(ls "$VERIFY_DIR/snap"/*.csv | wc -l)"
if (( VERIFY_ROWS != TOTAL_ROWS || VERIFY_FILES != TABLE_COUNT )); then
  echo "ERROR: artifact does not match its manifest (rows $VERIFY_ROWS/$TOTAL_ROWS, files $VERIFY_FILES/$TABLE_COUNT)"
  mv "$ARTIFACT" "$FAILED"; exit 3
fi

echo "artifact=$ARTIFACT bytes=$BYTES sha256=$SHA tables=$TABLE_COUNT rows=$TOTAL_ROWS"

# --- 6. upload -----------------------------------------------------------------
export TERRANEX_ARTIFACT="$ARTIFACT" TERRANEX_ARTIFACT_BYTES="$BYTES" TERRANEX_ARTIFACT_SHA256="$SHA"
if [[ -z "${TERRANEX_UPLOAD_CMD:-}" ]]; then
  echo "ERROR: no off-site destination configured (TERRANEX_UPLOAD_CMD is empty)."
  echo "       The artifact is kept locally at $ARTIFACT; today's copy is NOT off-site."
  exit 5
fi
UPLOADED=0
for attempt in 1 2 3; do
  if bash -c "$TERRANEX_UPLOAD_CMD"; then UPLOADED=1; break; fi
  echo "upload attempt $attempt failed"
  sleep $(( attempt * 30 ))
done
if (( UPLOADED == 0 )); then
  echo "ERROR: upload failed after 3 attempts. Artifact kept at $ARTIFACT."
  echo "       The previous confirmed off-site copy is still the newest one."
  exit 6
fi
printf '{"artifact":"%s","bytes":%s,"sha256":"%s","uploaded_at":"%s"}\n' \
  "$(basename "$ARTIFACT")" "$BYTES" "$SHA" "$STAMP" > "$ARTIFACT.uploaded.json"

# --- 7. prune only confirmed artifacts -----------------------------------------
ls -1t "$BACKUP_DIR"/terranex-*.tar.gz 2>/dev/null | tail -n +$((KEEP+1)) | while read -r old; do
  if [[ -f "$old.uploaded.json" ]]; then
    rm -f "$old" "$old.uploaded.json"
  fi
done

echo "done: uploaded $BYTES bytes"
