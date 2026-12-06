# Copias de seguridad cifradas (GSB-106)

El plan gratuito de Supabase **no ofrece copias de seguridad gestionadas**. Esta solución no tiene
coste: GitHub Actions y sus artefactos son gratuitos en repositorios públicos.

## Qué hace

Flujo `.github/workflows/copia-seguridad.yml`, que se ejecuta cada día a las 02:23 UTC y también a
mano. Usa `scripts/copias/copia-seguridad.mjs`:

1. **Copia los datos** del esquema `gsb` con `pg_dump` 17, solo datos. La estructura ya está en
   `supabase/migrations/`. También descarga las **fotos publicadas** por su URL pública.
2. **Empaqueta** con un manifiesto (filas por tabla y SHA-256) y **cifra** con AES-256 (GnuPG,
   cifrado simétrico) usando una frase de paso que custodia VXG.
3. **Comprueba que se puede recuperar**, en cada ejecución:
   - descifra el archivo cifrado;
   - lo restaura en un PostgreSQL efímero con las migraciones del repositorio;
   - compara las filas tabla a tabla.

   Si algo no coincide, el flujo falla y no guarda la copia.

4. Guarda **solo el archivo cifrado** como artefacto durante **90 días** y borra siempre todo lo
   que no está cifrado, también si algo falla.

Verificado en local (GSB-107):

- copia, cifrado, descifrado y restauración con 15 tablas, con las filas coincidentes;
- una frase de paso incorrecta no descifra;
- no quedan temporales en claro.

Pruebas: `tests/unit/copias.test.ts`.

**No incluye**:

- las cuentas del equipo (`auth`), que se vuelven a invitar;
- las fotos todavía no aprobadas, que están en cuarentena privada y solo se podrían copiar con la
  clave `service_role`, que no se usa aquí.

## Seguridad

- Los secretos están en el **entorno de GitHub `copias-seguridad`**, restringido a la rama
  `main`. Ningún flujo de otra rama puede leerlos.
- Los artefactos de un repositorio público los puede descargar cualquier persona con cuenta de
  GitHub. Por eso **solo se guarda el archivo cifrado**, y la frase de paso debe ser **aleatoria y
  de 32 caracteres como mínimo**. El script se niega a funcionar con menos.
- Sin la frase de paso **no hay forma de recuperar las copias**. VXG debe guardarla en su gestor
  de contraseñas, fuera de GitHub.
- La conexión a la base de datos es una credencial con acceso completo. Mejora posterior (P-41):
  usar un rol de solo lectura exclusivo para las copias.

## Activación (Work, con autorización; unos 10 minutos, desde el teléfono)

Requisito: conocer la contraseña de la base de datos de Supabase, la que se fijó al crear el
proyecto. **Si no se conoce, restablecerla es un cambio de credenciales y necesita autorización
expresa.** No afecta a la web ni a las funciones del servidor, que usan claves de API, no esa
contraseña.

1. **Frase de paso.** Genera en tu gestor de contraseñas una contraseña aleatoria de 32 caracteres
   o más y guárdala allí con el nombre «GSB copias de seguridad».
2. **Cadena de conexión.**
   - En Chrome, «Sitio de escritorio», entra en <https://supabase.com/dashboard>, proyecto
     `gfijpxokvfbekuqxyjgm`, y pulsa **Connect**.
   - Elige **Session pooler** y copia la URI. Empieza por `postgresql://postgres.gfijpxokvfbekuqxyjgm:`
     y termina en `:5432/postgres`.
   - Sustituye `[YOUR-PASSWORD]` por la contraseña de la base de datos.
3. **Entorno protegido en GitHub.**
   - En Chrome, «Versión para ordenador», abre el repositorio → **Settings → Environments**.
   - Si ya existe `copias-seguridad`, ábrelo. Si no, **New environment** con ese nombre exacto.
   - En **Deployment branches and tags**, elige **Selected branches and tags** → **Add deployment
     branch or tag rule** → `main`.
4. **Secretos del entorno**, en la misma pantalla → **Add environment secret**:
   - `GSB_COPIA_DB_URL`: la URI del paso 2;
   - `GSB_COPIA_FRASE`: la frase del paso 1.
5. **Primera copia.** **Actions → Copia de seguridad → Run workflow** (rama `main`). Debe terminar
   en verde, con el artefacto `copia-gsb-N`. El resumen muestra solo recuentos, nunca datos.
6. **Comprobación.** Comunica solo el enlace de la ejecución. Claude revisa el registro: la
   restauración en el PostgreSQL efímero debe coincidir, tabla a tabla, con los recuentos del
   volcado. Si la ejecución termina en verde **con el aviso «faltan secretos»**, los secretos no
   están en el entorno correcto.

No pegues la URI ni la frase de paso en el chat ni en ningún archivo del repositorio.

## Recuperación (solo ante una pérdida real y con autorización expresa)

En un ordenador con GnuPG y PostgreSQL 17:

```bash
# 1. Descargar el artefacto desde Actions (archivo .zip que contiene copia-gsb-<fecha>.tar.gpg)
gpg --decrypt --output copia.tar copia-gsb-<fecha>.tar.gpg   # pide la frase de paso
mkdir copia && tar -C copia -xf copia.tar
cat copia/manifiesto.json                                      # filas por tabla y SHA-256
sha256sum copia/gsb.dump                                       # debe coincidir con sha256Volcado
# 2. Generar el SQL de datos y cargarlo en una base con TODAS las migraciones ya aplicadas
pg_restore --data-only --file datos.sql copia/gsb.dump
psql "<conexión de destino>" -v ON_ERROR_STOP=1 -1 \
  -c 'set session_replication_role = replica' -f datos.sql
```

- Antes de cargar en una base que ya tenga datos, hay que vaciar las tablas de `gsb`. Es lo que
  hace el script en su restauración de prueba.
- Las fotos están en `copia/fotos/`, con la misma ruta que tenían en `fotos-publicas`.
- `session_replication_role` necesita privilegios de administración de la base de datos.
- Restaurar en producción o en otro proyecto **requiere autorización expresa**. No se crean
  proyectos de Supabase sin ella.
