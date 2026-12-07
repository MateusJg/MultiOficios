#!/usr/bin/env bash
# Restaura un respaldo:  ./scripts/restore.sh backups/multioficios_XXXX.sql.gz
# (reemplaza los datos actuales de la base de datos)
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -eq 1 ] || { echo "Uso: $0 archivo.sql.gz"; exit 1; }
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"
[ -f .env ] && set -a && . ./.env && set +a
DB_USER="${POSTGRES_USER:-multioficios}"
DB_NAME="${POSTGRES_DB:-multioficios}"
read -r -p "Esto reemplaza los datos actuales de '$DB_NAME'. ¿Continuar? (s/N) " ok
[ "$ok" = "s" ] || exit 0
gunzip -c "$1" | docker compose -f "$COMPOSE_FILE" exec -T db psql -U "$DB_USER" -d "$DB_NAME"
echo "Restauración completada. Reinicia el backend: docker compose -f $COMPOSE_FILE restart backend"
