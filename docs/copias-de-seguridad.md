# Copias de seguridad cifradas (GSB-106, revisadas en GSB-124)

El plan gratuito de Supabase **no ofrece copias de seguridad gestionadas**. Esta solución no tiene
coste: GitHub Actions y sus artefactos son gratuitos en repositorios públicos.

## Qué hace

Flujo `.github/workflows/copia-seguridad.yml` (cada día a las 02:23 UTC y a mano), con
`scripts/copias/copia-seguridad.mjs` en dos pasos separados:

1. **Crear** (paso «Crear la copia cifrada»):
   - **datos** del esquema `gsb` con `pg_dump` 17, solo datos y con RLS activa. La estructura está
     en `supabase/migrations/`;
   - **fotografías** de los **dos** buckets, `fotos-cuarentena` (originales, privados) y
     `fotos-publicas`, con las claves S3 de Storage. Sin ellas, solo las públicas;
   - comprueba que están **todas** las fotos que espera `gsb.fotos`;
   - manifiesto con el **SHA-256 de cada archivo**, cifrado **AES-256** (GnuPG, simétrico, con la
     frase de paso de VXG) y archivo `.sha256` del resultado cifrado.
2. **Verificar** (paso «Verificar la copia»):
   - comprueba el SHA-256 del archivo cifrado;
   - lo descifra exigiendo la **verificación de integridad de GnuPG** (un solo byte alterado se
     detecta);
   - comprueba el SHA-256 de cada archivo con el manifiesto (ni falta ni sobra ninguno);
   - restaura los datos en un PostgreSQL **efímero** con las migraciones y compara las filas tabla
     a tabla.
3. **Guarda solo lo cifrado** (`.tar.gpg` y `.tar.gpg.sha256`) como artefacto, **90 días**. Lo que
   no está cifrado se borra siempre, también si algo falla.

| Resultado                                      | Flujo                                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------- |
| Copia completa y recuperable                   | Verde                                                                   |
| Faltan fotografías                             | **Rojo**: el archivo cifrado se guarda igualmente, para no perder datos |
| Error al volcar, cifrar, descifrar o restaurar | **Rojo**                                                                |
| Faltan los secretos obligatorios               | Verde con aviso «Copias sin activar»: no hace nada                      |

**No incluye las cuentas del equipo** (esquema `auth`): ni contraseñas ni **secretos TOTP**, que
nunca se exportan. Ver «Recuperación de las cuentas de administración».

### Verificado en local (GSB-124)

Con una base de datos sintética («PRUEBA») y la credencial `gsb_copias`:

- copia, cifrado, descifrado, comprobación de resúmenes y restauración de 15 tablas, con las
  filas coincidentes;
- sin las fotos de la cuarentena: salida «incompleta» (2) y archivo cifrado conservado;
- con un `aws` simulado (claves solo por variables de entorno): copia completa (0);
- un byte alterado: detectado por el SHA-256 y, con el `.sha256` también alterado, por GnuPG
  («encrypted message has been manipulated»); una frase incorrecta no descifra;
- una tabla nueva sin política de copia: error antes de volcar, sin archivo.

**NO VERIFICADO:** la ejecución en GitHub contra producción, la CLI `aws` contra el S3 de Supabase
Storage y la conexión de `gsb_copias` a través del pooler de Supabase.

Pruebas: `tests/unit/copias.test.ts` y `tests/db/conservacion-copias.test.ts`.

## Seguridad

- **Entorno `copias-seguridad`**, restringido a `main`: ningún flujo de otra rama lee sus secretos.
- **Cada secreto solo en su paso**:
  - «Crear» recibe la conexión, la frase y las claves S3;
  - «Verificar» recibe solo la frase;
  - la comprobación inicial solo sabe si existen.

  Ni `npm ci` (que además se ejecuta con `--ignore-scripts`), ni `checkout` (sin credenciales
  persistidas), ni `setup-node`, ni la subida del artefacto los reciben.

- **Registros sin datos personales.** Solo recuentos. Los errores se limpian antes de mostrarse
  (`sanear`): se eliminan las líneas `DETAIL`, `CONTEXT` y `QUERY` (que pueden contener filas
  completas), los valores entre comillas, los correos y las URL.
- **Artefactos públicos.** En un repositorio público, cualquiera con cuenta de GitHub puede
  descargarlos. Por eso solo se guarda lo cifrado, y la frase debe ser aleatoria y tener 32
  caracteres como mínimo (el script se niega con menos).
- **Sin la frase no hay recuperación.** VXG la guarda en su gestor de contraseñas, fuera de GitHub.

### Credencial de mínimos privilegios: `gsb_copias` (migración `20261207100000`)

En lugar de la contraseña de la base de datos, que Work no tiene y **no se restablece**:

- solo **lectura** del esquema `gsb`. Sin acceso a `auth` (cuentas, MFA), a `storage` ni a las
  funciones `api`;
- sus transacciones son de **solo lectura** por defecto, y admite como máximo **2 conexiones**;
- no puede iniciar sesión hasta que se activa;
- lee con **RLS activa** mediante una política propia en cada tabla. Si una tabla nueva no la
  tuviera, la copia falla antes de volcar (`gsb.copias_tablas_sin_politica()`), y una prueba de
  base de datos lo detecta en el CI;
- la contraseña la genera la base de datos y se muestra **una sola vez**
  (`gsb.activar_credencial_copias()`). No se escribe ninguna clave en el editor SQL, que guarda el
  historial de consultas. Se puede renovar volviendo a ejecutarla.

**Fotografías:** las claves S3 de Supabase Storage dan acceso a **todo Storage** (no a la base de
datos ni a las cuentas). Es el mínimo disponible para leer el bucket privado sin usar la clave
`service_role`. Se pueden revocar en cualquier momento en Storage → Settings → S3 Access Keys.

## Activación (Work, con autorización)

**Requisito previo:** aplicar en producción la migración `20261207100000_conservacion_y_copias.sql`,
que es una operación SQL manual y autorizada. **No activa ninguna purga.**

Chrome en Android con «Versión para ordenador». **No pegues ningún secreto en el chat ni en el
repositorio.**

1. **Frase de paso.** Genera en el gestor de contraseñas una contraseña aleatoria de 32 caracteres
   o más y guárdala como «GSB copias de seguridad».
2. **Credencial de la base de datos.** En supabase.com/dashboard, proyecto `gfijpxokvfbekuqxyjgm`
   → **SQL Editor**:
   - ejecuta `select gsb.activar_credencial_copias();`;
   - copia el resultado (40 caracteres) al gestor de contraseñas. No se vuelve a mostrar;
   - cierra la pestaña sin guardar la consulta.
3. **Cadena de conexión.** Pulsa **Connect** → **Session pooler** y copia la URI. Cambia el usuario
   `postgres.gfijpxokvfbekuqxyjgm` por `gsb_copias.gfijpxokvfbekuqxyjgm`, y `[YOUR-PASSWORD]` por la
   clave del paso 2. Queda `postgresql://gsb_copias.gfijpxokvfbekuqxyjgm:<clave>@…:5432/postgres`.
4. **Claves S3 de Storage** (para copiar la cuarentena): **Storage → Settings → S3 Access Keys →
   New access key**, con la descripción «GSB copias». Anota el _Access key ID_ y el _Secret access
   key_ (este último solo se muestra una vez).
5. **Secretos del entorno** en GitHub: repositorio → **Settings → Environments → copias-seguridad →
   Add environment secret**:
   - `GSB_COPIA_DB_URL`: la URI del paso 3;
   - `GSB_COPIA_FRASE`: la frase del paso 1;
   - `GSB_COPIA_S3_ID` y `GSB_COPIA_S3_CLAVE`: las claves del paso 4.
6. **Primera copia:** **Actions → Copia de seguridad → Run workflow** (rama `main`). Comunica solo el
   enlace de la ejecución. Claude revisa el registro, que solo contiene recuentos.

Si el pooler rechaza `gsb_copias` (NO VERIFICADO que lo admita), Claude dará la alternativa sin
cambiar credenciales.

## Recuperación (solo ante una pérdida real y con autorización expresa)

En un ordenador con GnuPG y PostgreSQL 17:

```bash
# 1. Descargar el artefacto de Actions (.zip con copia-gsb-<fecha>.tar.gpg y su .sha256)
sha256sum -c copia-gsb-<fecha>.tar.gpg.sha256                  # integridad del archivo cifrado
gpg --decrypt --output copia.tar copia-gsb-<fecha>.tar.gpg     # pide la frase; falla si se alteró
mkdir copia && tar -C copia -xf copia.tar
cat copia/manifiesto.json                                      # filas, fotos y SHA-256 de cada archivo
(cd copia && sha256sum gsb.dump)                               # compárese con "archivos" del manifiesto
# 2. Datos: cargarlos en una base con TODAS las migraciones aplicadas y las tablas de gsb vacías
pg_restore --data-only --file datos.sql copia/gsb.dump
psql "<conexión de destino>" -v ON_ERROR_STOP=1 -1 \
  -c 'set session_replication_role = replica' -f datos.sql
```

### Fotografías

En `copia/fotos/fotos-cuarentena/` y `copia/fotos/fotos-publicas/`, con la **misma ruta** que en
Storage (la de `gsb.fotos.ruta_cuarentena` y `ruta_publica`). Se suben a los buckets del mismo
nombre conservando la ruta:

- con la CLI de AWS y las claves S3:
  `aws s3 sync copia/fotos/fotos-cuarentena s3://fotos-cuarentena --endpoint-url https://<ref>.storage.supabase.co/storage/v1/s3`
  (y lo mismo para `fotos-publicas`);
- o a mano, desde Storage en el panel, si son pocas.

### Cuentas de administración (sin exportar secretos TOTP)

Las cuentas, las contraseñas y los factores TOTP están en `auth` y **no se copian nunca**. Un
secreto TOTP exportado permitiría suplantar el segundo factor. Para recuperar el acceso:

1. **Si se conserva el proyecto de Supabase**, las cuentas no se pierden con una restauración de
   `gsb`. Si una persona pierde su TOTP, la administración técnica borra ese factor con la API de
   administración de Supabase Auth (o desde Authentication → Users, si el panel lo ofrece; NO
   VERIFICADO), y la persona configura uno nuevo al entrar.
2. **Si hay que recuperar en un proyecto nuevo** (con autorización):
   - VXG invita de nuevo a cada persona (Authentication → Users → Invite). La persona activa su
     cuenta en `/gestion/activar/` y configura un **TOTP nuevo**;
   - la administración técnica asigna los roles en el editor SQL, sustituyendo los antiguos de
     `gsb.miembros_equipo`, que apuntan a cuentas que ya no existen;
   - la auditoría conserva los identificadores antiguos como registro histórico.
3. **Requisito organizativo:** VXG mantiene fuera de GitHub una lista del equipo (nombre, correo y
   rol). Es lo único necesario para volver a invitar a cada persona.

Restaurar en producción o en otro proyecto **requiere autorización expresa**. No se crean
proyectos de Supabase sin ella.
