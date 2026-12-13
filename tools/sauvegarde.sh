#!/usr/bin/env bash
# Nightly backup of the shared base: everything the app keeps in the public
# schema (tables, functions, grants, rows) and the accounts (auth.users and
# auth.identities, rows only), in one archive encrypted with a passphrase.
# The repository is public and so are its workflow artifacts: nothing leaves
# this script unencrypted.
#
#   SUPABASE_DB_URL=postgresql://… BACKUP_PASSPHRASE=… tools/sauvegarde.sh <dir>
#
# Writes <dir>/base-<UTC date>.tar.gz.gpg. Restoring: docs/DEPLOIEMENT.md,
# étape 12. Needs pg_dump no older than the server, tar and gpg.
set -euo pipefail

OUT="${1:?a folder for the archive}"
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is empty}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is empty}"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/base" "$OUT"

# The app's own schema, whole. No owners: a new project restores it as its
# own user. Grants stay, since the app reaches its functions through them.
pg_dump "$SUPABASE_DB_URL" --schema=public --no-owner \
  --file="$WORK/base/public.sql"
# Every Supabase project already has its public schema: restoring must not
# stop on creating it again.
sed -i 's/^CREATE SCHEMA public;$/CREATE SCHEMA IF NOT EXISTS public;/' "$WORK/base/public.sql"

# Accounts: rows only, the schema belongs to Supabase and comes with any
# project. A pattern that matches nothing is skipped, so an older base without
# auth.identities still backs up its users.
pg_dump "$SUPABASE_DB_URL" --data-only --table=auth.users --table=auth.identities \
  --file="$WORK/base/comptes.sql"

# A dump that lacks the groups table is no backup: fail loudly, so the run
# turns red and GitHub sends its e-mail, rather than keep an empty archive.
if ! grep -q 'marque_points_group' "$WORK/base/public.sql"; then
  echo "The dump has no marque_points_group table: is this the right base?" >&2
  exit 1
fi

cat > "$WORK/base/LISEZMOI.txt" <<TXT
Sauvegarde de la base de Together, faite le $(date -u '+%Y-%m-%d à %H:%M UTC').
public.sql  : les tables, les fonctions et les données de l'app.
comptes.sql : les comptes (auth.users, auth.identities), lignes seulement.
Pour remettre en place : docs/DEPLOIEMENT.md, étape 12.
TXT

NAME="base-$(date -u +%Y-%m-%d)"
tar -C "$WORK" -czf "$WORK/$NAME.tar.gz" base
# The passphrase goes through a pipe, never on a command line.
printf '%s' "$BACKUP_PASSPHRASE" | gpg --batch --yes --quiet --pinentry-mode loopback \
  --passphrase-fd 0 --symmetric --cipher-algo AES256 \
  --output "$OUT/$NAME.tar.gz.gpg" "$WORK/$NAME.tar.gz"

echo "Backup written: $OUT/$NAME.tar.gz.gpg ($(du -h "$OUT/$NAME.tar.gz.gpg" | cut -f1)," \
  "$(grep -c '^COPY ' "$WORK/base/public.sql") tables)"
