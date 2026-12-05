#!/usr/bin/env bash
# GSB-078 · Prueba LOCAL del borrado real en Supabase Storage (P-36).
#
# Levanta en contenedores el servidor real de Supabase Storage (storage-api) y PostgreSQL de
# Supabase, aplica las migraciones anteriores a 20261205100000, siembra datos FICTICIOS con la
# huella de producción y ejecuta SIN MODIFICAR supabase/manual/07-p34-y-retirada.sql. Después
# comprueba por HTTP, con el mismo cliente (storage-js) que usa el panel, quién puede borrar qué
# en «fotos-publicas». NO se conecta a ningún proyecto de Supabase.
#
# Requisitos: Docker. Uso: bash scripts/storage-local/ejecutar.sh
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
RED=gsb-storage-red
PG_IMG=supabase/postgres:17.12.0.006
ST_IMG=supabase/storage-api:v1.33.0
AUTH_IMG=supabase/gotrue:v2.186.0
CLAVE_BD=solo-prueba-local
SECRETO="$(head -c 48 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 40)"
export GSB_SECRETO_JWT="$SECRETO" GSB_URL_BD="postgres://postgres:$CLAVE_BD@127.0.0.1:54329/postgres"
export GSB_URL_STORAGE=http://127.0.0.1:5009

limpiar() {
  docker rm -f gsb-storage gsb-storage-db gsb-storage-auth >/dev/null 2>&1 || true
  docker network rm "$RED" >/dev/null 2>&1 || true
}
trap limpiar EXIT
limpiar
docker network create "$RED" >/dev/null

docker run -d --name gsb-storage-db --network "$RED" -p 54329:5432 -e POSTGRES_PASSWORD=$CLAVE_BD "$PG_IMG" >/dev/null
for _ in $(seq 1 60); do docker exec gsb-storage-db pg_isready -U postgres -h localhost >/dev/null 2>&1 && break; sleep 1; done
sleep 4
docker exec gsb-storage-db psql -h localhost -U supabase_admin -d postgres -qc \
  "alter role supabase_storage_admin with password '$CLAVE_BD'; alter role supabase_auth_admin with password '$CLAVE_BD'"

# Esquema auth real (auth.jwt(), auth.uid(), auth.mfa_factors…): lo crean las migraciones de
# Supabase Auth al arrancar. Solo se usa para eso y se detiene.
docker run -d --name gsb-storage-auth --network "$RED" \
  -e GOTRUE_DB_DRIVER=postgres \
  -e "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:$CLAVE_BD@gsb-storage-db:5432/postgres" \
  -e API_EXTERNAL_URL=http://127.0.0.1:9998 -e GOTRUE_API_HOST=0.0.0.0 -e PORT=9998 \
  -e GOTRUE_SITE_URL=http://127.0.0.1/ -e "GOTRUE_JWT_SECRET=$SECRETO" \
  "$AUTH_IMG" >/dev/null
for _ in $(seq 1 60); do
  docker exec gsb-storage-db psql -h localhost -U supabase_admin -d postgres -tAc \
    "select to_regprocedure('auth.jwt()') is not null and to_regclass('auth.mfa_factors') is not null" 2>/dev/null | grep -q t && break
  sleep 1
done
sleep 2
docker rm -f gsb-storage-auth >/dev/null

CLAVES="$(node "$RAIZ/scripts/storage-local/prueba-borrado.mjs" --claves)"
docker run -d --name gsb-storage --network "$RED" -p 5009:5000 \
  -e "DATABASE_URL=postgres://supabase_storage_admin:$CLAVE_BD@gsb-storage-db:5432/postgres" \
  -e "PGRST_JWT_SECRET=$SECRETO" -e "AUTH_JWT_SECRET=$SECRETO" \
  -e "ANON_KEY=$(echo "$CLAVES" | sed -n 1p)" -e "SERVICE_KEY=$(echo "$CLAVES" | sed -n 2p)" \
  -e STORAGE_BACKEND=file -e FILE_STORAGE_BACKEND_PATH=/var/lib/storage -e FILE_SIZE_LIMIT=52428800 \
  -e TENANT_ID=stub -e REGION=stub -e GLOBAL_S3_BUCKET=stub -e ENABLE_IMAGE_TRANSFORMATION=false \
  "$ST_IMG" >/dev/null
for _ in $(seq 1 60); do curl -sf -m 2 "$GSB_URL_STORAGE/status" >/dev/null && break; sleep 1; done
curl -sf -m 2 "$GSB_URL_STORAGE/status" >/dev/null || { docker logs gsb-storage | tail -30; exit 1; }

node "$RAIZ/scripts/storage-local/prueba-borrado.mjs"
