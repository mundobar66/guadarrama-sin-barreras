#!/usr/bin/env bash
# =============================================================================
# Despliegue en el proyecto REAL de Supabase mediante la API de gestión.
#
#   scripts/supabase/desplegar.sh <paso>
#   pasos: proyecto | migraciones | api | auth | funciones | clave | todo
#
# - Solo actúa sobre el proyecto llamado exactamente "guadarrama-sin-barreras"
#   (se detiene si no hay exactamente uno). Nunca toca otros proyectos.
# - No contiene secretos. El token de la API de gestión se toma de
#   SUPABASE_ACCESS_TOKEN o lo inyecta el proxy del entorno en la nube.
# - Nunca imprime claves secretas: el paso "clave" solo muestra la publishable/anon.
# - Las migraciones se aplican en orden; supabase/pruebas/ NUNCA se aplica.
# =============================================================================
set -euo pipefail

API=https://api.supabase.com/v1
NOMBRE=guadarrama-sin-barreras
SITIO=https://mundobar66.github.io/guadarrama-sin-barreras/
RAIZ=$(cd "$(dirname "$0")/../.." && pwd)

cabecera=()
if [[ -n "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
  cabecera=(-H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}")
fi

llamar() { # método ruta [argumentos curl…]
  local metodo=$1 ruta=$2
  shift 2
  local salida codigo
  salida=$(curl -sS -X "$metodo" "${cabecera[@]}" -w $'\n%{http_code}' "$API$ruta" "$@")
  codigo=${salida##*$'\n'}
  salida=${salida%$'\n'*}
  if [[ $codigo -ge 300 ]]; then
    echo "✗ $metodo $ruta → HTTP $codigo: $(echo "$salida" | head -c 500)" >&2
    return 1
  fi
  printf '%s' "$salida"
}

ref_proyecto() {
  local refs
  refs=$(llamar GET /projects | jq -r --arg n "$NOMBRE" '[.[] | select(.name == $n)] | if length == 1 then .[0].id else error("Se esperaba exactamente un proyecto \($n), hay \(length)") end')
  [[ $refs =~ ^[a-z0-9]{20}$ ]] || { echo "✗ Identificador de proyecto no válido" >&2; exit 1; }
  echo "$refs"
}

paso_proyecto() {
  llamar GET /projects | jq --arg n "$NOMBRE" '.[] | select(.name == $n) | {nombre: .name, ref: .id, region, estado: .status}'
}

# Sin argumentos solo actúa sobre un proyecto vacío (sin el esquema gsb): las migraciones no
# son idempotentes. En un proyecto ya preparado hay que indicar qué archivos aplicar, p. ej.:
#   desplegar.sh migraciones 20261203130000_revision_pr5.sql
paso_migraciones() {
  local ref=$1; shift
  local archivos=()
  if (($#)); then
    for n in "$@"; do
      [[ -f "$RAIZ/supabase/migrations/$n" ]] || { echo "✗ No existe la migración $n" >&2; exit 1; }
      archivos+=("$RAIZ/supabase/migrations/$n")
    done
  else
    local existe
    existe=$(jq -n --arg q "select to_regnamespace('gsb') is not null as hay" '{query: $q}' |
      llamar POST "/projects/$ref/database/query" -H 'Content-Type: application/json' --data-binary @- |
      jq -r '.[0].hay')
    if [[ $existe != false ]]; then
      echo "✗ El proyecto ya tiene el esquema gsb: indica las migraciones nuevas que hay que aplicar." >&2
      exit 1
    fi
    archivos=("$RAIZ"/supabase/migrations/*.sql)
  fi
  for f in "${archivos[@]}"; do
    echo "→ Aplicando $(basename "$f")…"
    jq -n --rawfile q "$f" '{query: $q}' | llamar POST "/projects/$ref/database/query" \
      -H 'Content-Type: application/json' --data-binary @- >/dev/null
    echo "  ✓ aplicada"
  done
}

paso_api() { # Solo se expone el esquema api (gsb permanece oculto).
  local ref=$1
  llamar PATCH "/projects/$ref/postgrest" -H 'Content-Type: application/json' \
    -d '{"db_schema":"api","max_rows":1000}' | jq '{db_schema, max_rows}'
}

paso_auth() { # Sin registro abierto; TOTP activado; redirecciones solo al sitio.
  local ref=$1
  jq -n --arg s "$SITIO" '{
      site_url: $s, uri_allow_list: $s, disable_signup: true,
      mfa_totp_enroll_enabled: true, mfa_totp_verify_enabled: true,
      mfa_max_enrolled_factors: 3, password_min_length: 12
    }' | llamar PATCH "/projects/$ref/config/auth" -H 'Content-Type: application/json' --data-binary @- |
    jq '{site_url, disable_signup, mfa_totp_enroll_enabled, mfa_totp_verify_enabled, password_min_length}'
}

# enviar-incidencia es pública (verify_jwt=false; protegida por validación, límites y moderación).
# aprobar-foto exige JWT en la pasarela (verify_jwt=true) y además comprueba rol y MFA.
paso_funciones() {
  local ref=$1; shift
  local fn jwt
  for fn in ${*:-enviar-incidencia aprobar-foto}; do
    case $fn in
      enviar-incidencia) jwt=false ;;
      aprobar-foto) jwt=true ;;
      *) echo "✗ Función desconocida: $fn" >&2; exit 1 ;;
    esac
    echo "→ Desplegando la función $fn (verify_jwt=$jwt)…"
    llamar POST "/projects/$ref/functions/deploy?slug=$fn" \
      -F "metadata={\"entrypoint_path\":\"index.ts\",\"name\":\"$fn\",\"verify_jwt\":$jwt};type=application/json" \
      -F "file=@$RAIZ/supabase/functions/$fn/index.ts;filename=index.ts;type=application/typescript" |
      jq '{slug, version, status}'
  done
}

paso_clave() { # Solo claves PÚBLICAS: publishable o la anon heredada.
  local ref=$1
  llamar GET "/projects/$ref/api-keys?reveal=false" |
    jq -r '[.[] | select(.type == "publishable" or .name == "anon")] | .[] | "\(.type // .name)\t\(.api_key)"'
  echo "URL: https://$ref.supabase.co"
}

case "${1:-}" in
  proyecto) paso_proyecto ;;
  migraciones | api | auth | funciones | clave)
    paso=$1; shift
    ref=$(ref_proyecto) # asignación aparte: con set -e, un fallo aquí detiene el script
    "paso_$paso" "$ref" "$@"
    ;;
  todo)
    ref=$(ref_proyecto)
    paso_migraciones "$ref"; paso_api "$ref"; paso_auth "$ref"; paso_funciones "$ref"; paso_clave "$ref"
    ;;
  *) echo "Uso: $0 proyecto|migraciones [archivo.sql…]|api|auth|funciones|clave|todo" >&2; exit 2 ;;
esac
