#!/bin/sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL must be set." >&2
  exit 1
fi

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "pg_dump is required on the machine running this backup." >&2
  exit 1
fi

BACKUP_DIR=${BACKUP_DIR:-./backups}
RETENTION_DAYS=${RETENTION_DAYS:-14}
case "$RETENTION_DAYS" in
  ''|*[!0-9]*) echo "RETENTION_DAYS must be a positive number." >&2; exit 1 ;;
esac
if [ "$RETENTION_DAYS" -lt 1 ] || [ "$RETENTION_DAYS" -gt 365 ]; then
  echo "RETENTION_DAYS must be between 1 and 365." >&2
  exit 1
fi

umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
STAMP=$(date -u '+%Y%m%dT%H%M%SZ')
OUTPUT_FILE="$BACKUP_DIR/atomic-chess-$STAMP.dump"
cleanup() {
  [ ! -f "$OUTPUT_FILE" ] || rm -f "$OUTPUT_FILE"
}
trap cleanup EXIT HUP INT TERM
pg_dump --format=custom --no-owner --no-acl --file="$OUTPUT_FILE" "$DATABASE_URL"
chmod 600 "$OUTPUT_FILE"
trap - EXIT HUP INT TERM
find "$BACKUP_DIR" -type f -name 'atomic-chess-*.dump' -mtime "+$RETENTION_DAYS" -delete
echo "Database backup created: $OUTPUT_FILE"
