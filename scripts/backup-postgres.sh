#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${ROOT_DIR}/backups"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="${BACKUP_DIR}/cotegov_${TIMESTAMP}.sql.gz"
TEMP_FILE="${BACKUP_FILE}.tmp"

if [[ ! "${RETENTION_DAYS}" =~ ^[0-9]+$ ]]; then
  echo "RETENTION_DAYS deve ser um inteiro não negativo." >&2
  exit 2
fi

mkdir -p "${BACKUP_DIR}"
trap 'rm -f -- "${TEMP_FILE}"' EXIT

docker compose -f "${ROOT_DIR}/docker-compose.prod.yml" exec -T db \
  pg_dump --no-owner --no-acl | gzip -9 > "${TEMP_FILE}"
mv -- "${TEMP_FILE}" "${BACKUP_FILE}"
sha256sum "${BACKUP_FILE}" > "${BACKUP_FILE}.sha256"

find "${BACKUP_DIR}" -type f -name 'cotegov_*.sql.gz*' -mtime "+${RETENTION_DAYS}" -delete
printf 'Backup criado: %s\n' "${BACKUP_FILE}"
