#!/usr/bin/env bash
# Respaldo de la base de datos PostgreSQL (se ejecuta en el servidor).
#   ./scripts/backup.sh                       -> usa docker-compose.yml
#   COMPOSE_FILE=docker-compose.prod.yml ./scripts/backup.sh
# Genera backups/multioficios_AAAAMMDD_HHMMSS.sql.gz y conserva los últimos 14.
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"
[ -f .env ] && set -a && . ./.env && set +a
DB_USER="${POSTGRES_USER:-multioficios}"
DB_NAME="${POSTGRES_DB:-multioficios}"

mkdir -p backups
OUT="backups/multioficios_$(date +%Y%m%d_%H%M%S).sql.gz"
docker compose -f "$COMPOSE_FILE" exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" --clean --if-exists | gzip > "$OUT"
echo "Respaldo creado: $OUT"
ls -1t backups/multioficios_*.sql.gz 2>/dev/null | tail -n +15 | xargs -r rm --
