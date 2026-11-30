#!/usr/bin/env bash
# Backup of the Exomusica website data: the database and the uploads (pictures, audio, everything under /uploads).
#
# Run it on the server, in the repository folder:
#     ./scripts/backup-data.sh               -> backups/<UTC time>/database.dump and uploads.zip
#     ./scripts/backup-data.sh 2026-12-01    -> backups/2026-12-01/ (the name is yours to choose)
#
# Needs: docker and docker compose, and this repository's containers running (postgres and backend).
# The two files are what the admin page "Backup and import" takes. See docs/BACKUP.md.
set -euo pipefail

cd "$(dirname "$0")/.."

STAMP="${1:-$(date -u +%Y-%m-%dT%H%M%SZ)}"
OUT="$PWD/backups/$STAMP"
mkdir -p "$OUT"

echo "Saving the database to $OUT/database.dump ..."
# pg_dump in its custom format: the import reads this format (and only this one)
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' </dev/null >"$OUT/database.dump"

echo "Zipping the uploads to $OUT/uploads.zip ..."
BACKEND="$(docker compose ps -q backend)"
if [ -z "$BACKEND" ]; then
  echo "The backend container is not running, so the uploads volume cannot be found." >&2
  exit 1
fi
# the named volume behind /app/uploads (the name is whatever compose gave it, so read it from the container)
VOLUME="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/app/uploads"}}{{.Name}}{{end}}{{end}}' "$BACKEND")"
# zip runs in a throwaway container that reads the volume read-only; its output goes straight to the file
docker run --rm -v "$VOLUME":/data:ro alpine:3.20 sh -c 'apk add --no-cache zip >/dev/null && cd /data && zip -qr - .' >"$OUT/uploads.zip"

# a short note with what was saved and when, for whoever finds the folder later
{
  echo "Exomusica backup"
  echo "made:      $(date -u +%Y-%m-%dT%H:%M:%SZ) (UTC)"
  echo "commit:    $(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
  echo "database:  database.dump (pg_dump custom format)"
  echo "uploads:   uploads.zip (the uploads folder; its files keep their paths)"
} >"$OUT/README.txt"

echo
ls -lh "$OUT"
echo "Done. Keep this folder somewhere safe; import it on the admin page 'Backup and import'."
