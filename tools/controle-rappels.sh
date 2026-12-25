#!/usr/bin/env bash
# Are the reminders really asked for by the database? Reads what its own job
# did (supabase/controle-rappels.sql, read only) and fails if it is broken.
#
#   SUPABASE_DB_URL=postgresql://… tools/controle-rappels.sh
set -euo pipefail
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is empty}"

facts="$(PGCONNECT_TIMEOUT=30 psql "$SUPABASE_DB_URL" -X -qtA -v ON_ERROR_STOP=1 \
  -f "$(dirname "$0")/../supabase/controle-rappels.sql")"
echo "$facts"
if grep -q '^PANNE' <<< "$facts"; then
  grep '^PANNE' <<< "$facts" | sed 's/^/::error::/'
  exit 1
fi
# An empty answer is not a good one.
[ "$(grep -c '^ok' <<< "$facts")" -eq 3 ] || { echo "::error::Réponse inattendue de la base"; exit 1; }
echo "Rappels envoyés par la base : tout va bien."
