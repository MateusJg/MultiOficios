#!/usr/bin/env bash
# Construye y levanta MultiOficios en el VPS y comprueba que quede funcionando.
# Sirve tanto para el primer despliegue como para actualizar tras cambiar el código.
#
#   ./scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
if [ ! -f .env ]; then
  echo "Falta el archivo .env. Créalo con:  ./scripts/init-env.sh tu-dominio.com"
  exit 1
fi
command -v docker >/dev/null || { echo "Docker no está instalado."; exit 1; }
set -a; . ./.env; set +a

echo ">> Construyendo y levantando los contenedores (la primera vez tarda unos minutos)..."
docker compose -f "$COMPOSE_FILE" up -d --build

echo ">> Esperando a que el backend y la base de datos estén sanos..."
status="starting"
for _ in $(seq 1 40); do
  status="$(docker inspect -f '{{.State.Health.Status}}' multioficios_backend 2>/dev/null || echo starting)"
  [ "$status" = "healthy" ] && break
  sleep 3
done

docker compose -f "$COMPOSE_FILE" ps
echo
if [ "$status" != "healthy" ]; then
  echo "El backend no quedó 'healthy'. Revisa los registros:"
  echo "  docker compose -f $COMPOSE_FILE logs --tail=80 backend"
  exit 1
fi

if [ "${DOMAIN#:}" != "$DOMAIN" ]; then
  echo "Listo. Abre ${PUBLIC_URL:-http://IP-DE-TU-VPS} y revisa ${PUBLIC_URL:-http://IP-DE-TU-VPS}/api/health"
else
  echo "Listo. Abre https://${DOMAIN} (el certificado HTTPS puede tardar un minuto en emitirse)."
  echo "Comprobación:  curl -s https://${DOMAIN}/api/health"
fi
