#!/usr/bin/env bash
# Prueba LOCAL del correo de «recuperar-incidencias» con Deno (el motor de las Edge Functions) contra
# un servidor SMTP real (aiosmtpd) con TLS implícito como el puerto 465 y AUTH obligatoria (GSB-223).
# No usa ningún servidor ni contraseña reales. Uso: scripts/smtp-local/probar.sh
set -euo pipefail
RAIZ=$(cd "$(dirname "$0")/../.." && pwd)
TMP=$(mktemp -d)
trap 'kill "${PID:-0}" 2>/dev/null || true; rm -rf "$TMP"' EXIT
python3 -m venv "$TMP/venv" && "$TMP/venv/bin/pip" -q install aiosmtpd==1.4.6
(cd "$TMP" && npm init -y >/dev/null && npm i -s deno@2) && DENO="$TMP/node_modules/.bin/deno"
cd "$TMP"
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.pem -days 1 -subj "/CN=CA PRUEBA" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout clave.pem -out srv.csr -subj "/CN=localhost" 2>/dev/null
printf "subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n" > ext.cnf
openssl x509 -req -in srv.csr -CA ca.pem -CAkey ca.key -CAcreateserial -out cert.pem -days 1 -extfile ext.cnf 2>/dev/null
mkdir correos && "$TMP/venv/bin/python" "$RAIZ/scripts/smtp-local/servidor.py" "$TMP/correos" >servidor.log 2>&1 &
PID=$!; sleep 2
F="file://$RAIZ/supabase/functions/recuperar-incidencias/index.ts"
for CLAVE in clave-PRUEBA-local incorrecta; do
  echo "== Contraseña: $CLAVE"
  SUPABASE_URL=https://local.invalid SUPABASE_SERVICE_ROLE_KEY=x GSB_RECUPERACION=activada \
    GSB_SMTP_CLAVE=$CLAVE GSB_SMTP_SERVIDOR=localhost GSB_SMTP_PUERTO=4650 GSB_SMTP_TIEMPO_MS=3000 \
    DENO_NO_UPDATE_CHECK=1 "$DENO" run --allow-env --allow-net --allow-read --cert ca.pem \
    "$RAIZ/scripts/smtp-local/prueba.ts" "$F"
done
N=$(ls correos | wc -l)
echo "Correos recibidos por el servidor local: $N (se espera 1: solo con la contraseña correcta)"
[ "$N" = 1 ]
