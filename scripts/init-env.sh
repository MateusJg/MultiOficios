#!/usr/bin/env bash
# Crea el archivo .env del VPS con contraseñas y claves ALEATORIAS.
#
#   ./scripts/init-env.sh tu-dominio.com     -> HTTPS automático con ese dominio
#   ./scripts/init-env.sh :80                -> solo HTTP, para probar por la IP del VPS
#
# No sobrescribe un .env existente. La contraseña del panel de administración
# se muestra UNA sola vez al final: anótala.
set -euo pipefail
cd "$(dirname "$0")/.."

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "Uso: $0 tu-dominio.com    (o  $0 :80  para probar por IP, sin HTTPS)"
  exit 1
fi
if [ -f .env ]; then
  echo "Ya existe un archivo .env: no se sobrescribe. Edítalo a mano o bórralo y vuelve a ejecutar."
  exit 1
fi
command -v openssl >/dev/null || { echo "Falta openssl (apt install openssl)"; exit 1; }

# Solo letras y números: evita problemas con símbolos en .env y Docker Compose
rand() { openssl rand -base64 64 | tr -dc 'A-Za-z0-9' | cut -c1-"$1"; }

DB_PASSWORD="$(rand 32)"
ADMIN_PASSWORD="$(rand 16)"
SIGNING_SECRET="$(rand 48)"

if [ "${DOMAIN#:}" != "$DOMAIN" ]; then
  SERVER_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
  PUBLIC_URL="http://${SERVER_IP:-IP-DE-TU-VPS}"
else
  PUBLIC_URL="https://${DOMAIN}"
fi

umask 077
cat > .env <<ENVFILE
# Generado por scripts/init-env.sh - NO lo subas a git ni lo compartas
POSTGRES_USER=multioficios
POSTGRES_DB=multioficios
POSTGRES_PASSWORD=${DB_PASSWORD}

ADMIN_MASTER_PASSWORD=${ADMIN_PASSWORD}
ESCROW_SIGNING_SECRET=${SIGNING_SECRET}

DOMAIN=${DOMAIN}
PUBLIC_URL=${PUBLIC_URL}
ENVFILE

echo "Archivo .env creado (permisos 600)."
echo
echo "  Dominio:                     ${DOMAIN}"
echo "  URL pública:                 ${PUBLIC_URL}"
echo "  Contraseña del administrador: ${ADMIN_PASSWORD}   <-- ANÓTALA, no se vuelve a mostrar"
echo
echo "Siguiente paso:  ./scripts/deploy.sh"
