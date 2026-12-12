# Copias cifradas: claves y primera restauración (versión simplificada) · GSB-223

**Estado:** las copias siguen **desactivadas**. Este documento resume los pasos para cuando se
autoricen. La referencia completa, con todas las comprobaciones de seguridad, está en
`copias-de-seguridad.md` (pasos 2 a 9) y en `restauracion-operativa.md`. Si hay alguna diferencia,
prevalecen esos documentos.

Hace falta un **ordenador** (Windows o Mac); no se puede hacer desde el teléfono. Nadie pide claves,
frases ni contraseñas por chat.

## Parte A · Generar la clave de VXG (una sola vez, unos 20 minutos)

Material: el ordenador, dos memorias USB y un gestor de contraseñas.

1. Instalar **Gpg4win** (gratuito, gpg4win.org) en Windows o **GPG Suite** en Mac.
2. Descargar `scripts/windows/copias-vxg.ps1` del repositorio (no contiene secretos).
3. En Windows, abrir PowerShell en esa carpeta, con la primera memoria USB puesta (por ejemplo, `E:`):
   ```
   powershell -ExecutionPolicy Bypass -File .\copias-vxg.ps1 generar -Destino E:\claves-vxg
   ```
4. GnuPG abre **su propia ventana** para la frase de paso. Escribir una frase larga (seis palabras
   o más) y guardarla **solo** en el gestor de contraseñas.
5. El script comprueba que la clave es «RSA y RSA» de 4096 bits y muestra el **identificador** de
   16 caracteres. Apuntarlo: no es secreto.
6. Copiar la carpeta `claves-vxg` a la **segunda** memoria USB. Cada memoria la guarda una persona
   distinta, y la frase de paso la custodia una tercera (ver la tabla de custodia de
   `copias-de-seguridad.md`).
7. **Prueba de la clave:** en Kleopatra, importar `privada-copias-vxg.asc` desde la segunda memoria,
   cifrar un texto de prueba para el identificador y descifrarlo con la frase. Si sale el mismo texto,
   la clave funciona.
8. Enviar a quien administre el proyecto **solo** `clave-publica-copias-vxg.asc` y el identificador.
   Nunca el archivo `privada-…`.

En Mac, o sin el script, se sigue la alternativa de `copias-de-seguridad.md` (paso 2) con `gpg`.

## Parte B · Activación (la hace el equipo técnico, con autorización expresa)

No requiere al usuario salvo para autorizar. Orden: clave pública en la base de datos (paso 3),
secreto de `exportar-fotos` (paso 4), credencial `gsb_copias` (paso 5), secretos de GitHub (paso 6),
fecha en Privacidad (paso 7) y primera copia manual en modo `ensayo` (paso 8). La copia queda como
artefacto de GitHub Actions durante 90 días.

## Parte C · Primera restauración completa (unos 30 a 60 minutos)

Material: el mismo ordenador o uno de confianza, un ejemplar de la clave privada y su frase.

1. **Descargar** la copia: GitHub → Actions → la ejecución de «Copia de seguridad» → Artifacts. Se
   obtienen `copia-gsb-<fecha>.tar` y `copia-gsb-<fecha>.tar.sha256`. Guardarlos en una carpeta
   **no sincronizada** (ni OneDrive, ni Google Drive, ni Dropbox).
2. **Comprobar y descifrar (nivel 3), sin base de datos.** Con la clave privada importada en Kleopatra:
   ```
   powershell -ExecutionPolicy Bypass -File .\copias-vxg.ps1 verificar -Copia .\copia-gsb-<fecha>.tar
   ```
   Debe terminar bien en todos los archivos (`GOODMDC`). El script borra lo descifrado al acabar.
3. **Restaurar en una base local (nivel 4).** Requiere Node.js 22 y Docker (o PostgreSQL local):
   ```bash
   docker run --name gsb-restauracion-prueba --rm -p 127.0.0.1:55432:5432 \
     -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17
   # en otra ventana, dentro de una copia del repositorio en el commit de la copia:
   npm ci
   export GSB_COPIA_CLAVE_ID='XXXXXXXXXXXXXXXX'
   export DATABASE_URL='postgres://postgres@127.0.0.1:55432/postgres'
   node scripts/copias/copia-seguridad.mjs verificar /ruta/copia
   node scripts/copias/copia-seguridad.mjs restaurar /ruta/copia /ruta/trabajo/resultado
   ```
   El resultado correcto termina en **«Copia RECUPERABLE»**, con las filas iguales tabla a tabla y
   todas las fotos descifradas.
4. **Limpiar:** parar el contenedor (`Ctrl+C`; se borra solo), borrar la carpeta `resultado` y quitar
   la clave privada del ordenador si no forma parte de la custodia.
5. **Comunicar** solo esto: fecha, enlace de la ejecución, «RECUPERABLE» o el mensaje de error,
   recuentos y duración. Sin datos personales ni capturas de datos.

Solo después de la parte C, y con una nueva autorización, se puede proponer pasar las copias de
`ensayo` a `activadas`. La prueba se repite cada tres meses.
