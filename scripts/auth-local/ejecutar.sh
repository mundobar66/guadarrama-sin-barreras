#!/usr/bin/env bash
# Verificación LOCAL del acceso del equipo contra Supabase Auth real (GSB-065).
#
# Levanta en contenedores Supabase Auth (GoTrue) y PostgreSQL de Supabase con la configuración
# propuesta para producción (docs/configuracion-auth-supabase.md): plantillas de
# supabase/plantillas-correo/, mínimo 12 caracteres, TOTP y registro desactivado. Los correos los
# guarda un receptor SMTP local, que no envía nada. Cuentas ficticias @ejemplo.invalid.
# NO se conecta a ningún proyecto de Supabase.
#
# Requisitos: Docker y `npm run build:pruebas` previo. Uso: bash scripts/auth-local/ejecutar.sh
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
TRABAJO="$(mktemp -d)"
RED=gsb-auth-red
PG_IMG=supabase/postgres:17.12.0.006
# Versión de producción comprobada el 05/12/2026 en /auth/v1/health: v2.199.0 (GSB-089).
AUTH_IMG="${GSB_AUTH_IMG:-supabase/gotrue:v2.199.0}"
# Ajustes extra para ensayar cambios de configuración, p. ej.:
#   GSB_AUTH_EXTRA='GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION=true'
EXTRA=()
for v in ${GSB_AUTH_EXTRA:-}; do EXTRA+=(-e "$v"); done
CLAVE_BD=solo-prueba-local
mkdir -p "$TRABAJO/correos"
head -c 32 /dev/urandom | base64 | tr -dc A-Za-z0-9 > "$TRABAJO/jwt.txt"

limpiar() {
  docker rm -f gsb-auth gsb-auth-db >/dev/null 2>&1 || true
  docker network rm "$RED" >/dev/null 2>&1 || true
  kill "${PIDS[@]}" 2>/dev/null || true
  rm -rf "$TRABAJO"
}
PIDS=()
trap limpiar EXIT

docker rm -f gsb-auth gsb-auth-db >/dev/null 2>&1 || true
docker network create "$RED" >/dev/null 2>&1 || true
PUERTA="$(docker network inspect "$RED" -f '{{(index .IPAM.Config 0).Gateway}}')"

python3 "$RAIZ/scripts/auth-local/smtp_sumidero.py" "$TRABAJO/correos" & PIDS+=($!)
(cd "$RAIZ/supabase/plantillas-correo" && exec python3 -m http.server 8099 --bind 0.0.0.0 >/dev/null 2>&1) & PIDS+=($!)
(cd "$RAIZ" && exec node scripts/serve-static.mjs --port 4173 >/dev/null 2>&1) & PIDS+=($!)

docker run -d --name gsb-auth-db --network "$RED" -e POSTGRES_PASSWORD=$CLAVE_BD "$PG_IMG" >/dev/null
for _ in $(seq 1 60); do docker exec gsb-auth-db pg_isready -U postgres -h localhost >/dev/null 2>&1 && break; sleep 1; done
sleep 4
docker exec gsb-auth-db psql -h localhost -U supabase_admin -d postgres -qc \
  "alter role supabase_auth_admin with password '$CLAVE_BD'"

docker run -d --name gsb-auth --network "$RED" -p 9999:9999 \
  -e GOTRUE_DB_DRIVER=postgres \
  -e "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:$CLAVE_BD@gsb-auth-db:5432/postgres" \
  -e API_EXTERNAL_URL=http://127.0.0.1:9999 -e GOTRUE_API_HOST=0.0.0.0 -e PORT=9999 \
  -e GOTRUE_SITE_URL=http://127.0.0.1:4173/guadarrama-sin-barreras/ \
  -e GOTRUE_URI_ALLOW_LIST=http://127.0.0.1:4173/guadarrama-sin-barreras/gestion/activar/ \
  -e "GOTRUE_JWT_SECRET=$(cat "$TRABAJO/jwt.txt")" -e GOTRUE_JWT_EXP=3600 \
  -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role \
  -e GOTRUE_DISABLE_SIGNUP=true -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=false \
  -e GOTRUE_PASSWORD_MIN_LENGTH=12 \
  -e GOTRUE_MFA_TOTP_ENROLL_ENABLED=true -e GOTRUE_MFA_TOTP_VERIFY_ENABLED=true \
  -e GOTRUE_SMTP_HOST="$PUERTA" -e GOTRUE_SMTP_PORT=2525 -e GOTRUE_SMTP_ADMIN_EMAIL=noreply@ejemplo.invalid \
  -e GOTRUE_MAILER_TEMPLATES_INVITE="http://$PUERTA:8099/invitacion.html" \
  -e GOTRUE_MAILER_TEMPLATES_RECOVERY="http://$PUERTA:8099/recuperacion.html" \
  -e GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 "${EXTRA[@]}" \
  "$AUTH_IMG" >/dev/null
for _ in $(seq 1 40); do curl -sf -m 2 http://127.0.0.1:9999/health >/dev/null && break; sleep 1; done

cd "$RAIZ"
GSB_AUTH_TRABAJO="$TRABAJO" node scripts/auth-local/integracion.mjs
