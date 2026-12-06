# Copias de seguridad cifradas en origen (P-41 · GSB-139, propuesta D de GSB-132)

> **DESARROLLADAS Y SIN ACTIVAR (GSB-139).** La dirección autorizó desarrollar la propuesta D, pero
> **no activarla en producción**. Hasta una autorización expresa:
>
> - no se aplica en producción la migración `20261208100000`;
> - no se despliega la función `exportar-fotos`;
> - no se establece la clave pública;
> - no se activa la credencial `gsb_copias`;
> - no se añaden secretos al entorno `copias-seguridad` de GitHub.
>
> Sin esa configuración, el flujo termina en verde con el aviso «Copias sin activar» y no lee ningún
> dato. **No se crean claves S3** (GSB-131).

El plan gratuito de Supabase **no ofrece copias de seguridad gestionadas**. Esta solución no tiene
coste: GitHub Actions y sus artefactos son gratuitos en repositorios públicos, y no necesita ningún
ordenador encendido.

## Qué resuelve (problemas de GSB-129)

| Problema (GSB-129 / GSB-131)                                   | Diseño D                                                                                                                                               |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Claves S3 globales (leen, escriben y borran saltándose RLS)    | **No se usan.** Las fotos las lee la función `exportar-fotos` **dentro de Supabase**                                                                   |
| Datos en claro en el ejecutor de GitHub                        | **Cifrado en origen:** la base de datos cifra cada tabla y cada foto con la **clave pública** de VXG antes de que salgan. GitHub solo ve texto cifrado |
| Una credencial de lectura filtrada daría acceso a toda la base | `gsb_copias` **ya no lee ninguna tabla**: solo puede ejecutar las 3 funciones de exportación, que devuelven texto cifrado, recuentos y huellas opacas  |
| Restauración diaria en GitHub (exigía descifrar allí)          | GitHub verifica **sin descifrar** (integridad y estructura). La restauración se prueba **trimestralmente** fuera de GitHub, con la clave privada       |
| Copias incompletas guardadas                                   | Una copia a la que le falta algo se **rechaza**: no se genera ni se guarda ningún archivo y el flujo termina en rojo                                   |

**Nadie con acceso a GitHub puede descifrar las copias.** La clave privada no está en GitHub, ni en
Supabase, ni en el repositorio: la custodia VXG (§«La clave de VXG»).

## Cómo funciona

```
Supabase (encargado, ya trata los datos)              GitHub Actions (solo texto cifrado)
┌───────────────────────────────────────┐            ┌──────────────────────────────────────┐
│ gsb.exportar_copia_cifrada()           │──cifrado──▶│ crear: comprueba la clave de destino │
│   cada tabla → JSON → pgcrypto (RSA)   │            │   de cada archivo y lo empaqueta     │
│ gsb.exportar_copia_fotos_esperadas()   │──huellas──▶│                                      │
│ función exportar-fotos                 │──cifrado──▶│ verificar: SHA-256, estructura y     │
│   Storage → api.servidor_cifrar_…()    │            │   cabeceras OpenPGP (sin secretos)   │
└───────────────────────────────────────┘            │ artefacto .tar + .sha256, 90 días    │
                                                     └──────────────────────────────────────┘
        VXG (fuera de GitHub y Supabase): clave privada → prueba trimestral de restauración
```

Migración `supabase/migrations/20261208100000_copias_cifrado_en_origen.sql`:

- **`gsb_copias` deja de leer.** Se retiran sus políticas `copias_lectura`, el `SELECT` sobre todas
  las tablas y secuencias, y los privilegios por defecto. Desaparece
  `gsb.copias_tablas_sin_politica()`. Sigue sin poder iniciar sesión hasta que se active
  (`gsb.activar_credencial_copias()`), con transacciones de solo lectura y 2 conexiones como máximo.
- **`gsb.copias_clave_publica`:** una sola fila con la clave **pública** armada y el identificador
  de su subclave de cifrado.
- **`gsb.establecer_clave_copias(clave)`:** solo la administración técnica, en el editor SQL.
  Rechaza las claves privadas, las claves sin subclave de cifrado y las de curva elíptica. Si falla,
  no guarda nada. Deja una marca en la auditoría.
- **`gsb.exportar_copia_cifrada(filas_por_parte)`:** recorre **todas** las tablas de `gsb`. Cada
  parte, de 2000 filas por defecto, va en JSON (una fila por línea), comprimida y cifrada con
  OpenPGP: AES-256, verificación de integridad (MDC) y clave pública RSA. Una tabla vacía devuelve
  una parte con 0 filas, para demostrar que se incluyó. Solo salen en claro el nombre de la tabla,
  el número de parte y el número de filas. Es `STABLE`, así que usa una sola instantánea.
- **`gsb.exportar_copia_fotos_esperadas()`:** las fotos que la copia debe contener, igual que en
  GSB-124:
  - el original de **todas** las fotos (`fotos-cuarentena`);
  - la copia publicada de las aprobadas (`fotos-publicas`).

  Cada foto se identifica por una **huella opaca** (SHA-256 de «bucket/ruta»), nunca por su ruta.

- **Para la función `exportar-fotos`** (solo `service_role`): `api.servidor_foto_para_copia(huella)`
  traduce la huella a bucket y ruta, y `api.servidor_cifrar_para_copia(bytes)` cifra una foto
  (6 MiB como máximo).

Función `supabase/functions/exportar-fotos`:

- recibe `POST {"id": "<huella>"}` con la cabecera `x-gsb-copia`, comparada en tiempo constante con
  el secreto `GSB_COPIA_FOTOS_CLAVE`;
- lee la foto de Storage con la clave de servicio, que **no sale de Supabase**;
- la cifra en la base de datos y devuelve **solo el cifrado**;
- sin el secreto, responde 503 y no hace nada. Nunca devuelve rutas.

Script `scripts/copias/copia-seguridad.mjs`:

| Orden       | Dónde                                 | Secretos                                        | Qué hace                                                                                                                                                                                                                                                                                      | Salida                               |
| ----------- | ------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `crear`     | GitHub, cada día                      | `GSB_COPIA_DB_URL`, `GSB_COPIA_FOTOS_CLAVE`     | Una transacción `REPEATABLE READ READ ONLY`. Comprueba que la base cifra para la clave esperada (`GSB_COPIA_CLAVE_ID`), recibe las partes con un cursor y pide cada foto cifrada (3 intentos). Comprueba la cabecera OpenPGP de cada archivo. Escribe el manifiesto, el `.tar` y su `.sha256` | 0 completa; **2 rechazada**; 1 error |
| `verificar` | GitHub, cada día                      | Ninguno                                         | SHA-256 del archivo y de cada archivo frente al manifiesto. Estructura completa: todas las partes y todas las fotos, nada de más. Cada archivo cifrado para la clave esperada, con RSA y protección de integridad                                                                             | 0 íntegra; 1 error                   |
| `restaurar` | Fuera de GitHub, con la clave privada | La clave privada (GnuPG) y la frase de la clave | Verifica, descifra exigiendo la integridad de GnuPG, restaura en una base **local** con las migraciones, compara las filas tabla a tabla y descifra las fotos en su ruta, comprobando que están todas                                                                                         | 0 recuperable; 1 error               |

**Manifiesto** (`manifiesto.json`, en claro dentro del `.tar`). Contiene:

- formato (`gsb-copia-3`) y fecha;
- identificador de la clave;
- filas y partes por tabla;
- huellas opacas de las fotos;
- SHA-256 de cada archivo;
- lista de migraciones del repositorio.

**Ningún dato personal**: una prueba comprueba que ni el `.tar` ni los registros contienen datos
de las filas.

## La clave de VXG (custodia independiente)

### Requisitos técnicos (VERIFICADOS en local, GSB-139)

- **OpenPGP con subclave de cifrado RSA**, de 4096 bits. `pgcrypto` ignora la clave principal y
  **no admite curvas elípticas**, que hoy son la opción por defecto de GnuPG.
- La estructura correcta es **«RSA y RSA»**: clave principal de firma más subclave de cifrado.
  `gsb.establecer_clave_copias()` rechaza cualquier otra.

### Generación (una sola vez, en un ordenador de VXG; no tiene que quedarse encendido)

La generación es más fiable en un ordenador que en el teléfono. La app OpenKeychain para Android
puede generar claves RSA, pero **no está verificado** que produzca una subclave RSA compatible con
`pgcrypto`.

- **Con Kleopatra (Windows, Gpg4win) o GPG Suite (Mac).** Los menús no están verificados:
  1. **Archivo → Nuevo par de claves OpenPGP**;
  2. en **Configuración avanzada**, elige **RSA 4096** y marca el cifrado con **RSA 4096**;
  3. pon una frase de paso larga.
- **Con la línea de órdenes:**
  1. `gpg --full-generate-key`;
  2. opción **«(1) RSA and RSA»**, **4096** bits y sin caducidad (o la que decida VXG);
  3. nombre: «VXG copias Guadarrama sin barreras».

Después:

1. **Clave pública**, que no es secreta:
   `gpg --armor --export "VXG copias" > clave-publica-copias-vxg.asc`.
2. **Identificador de la subclave de cifrado:** `gpg --list-keys --keyid-format long`. Es la línea
   `sub rsa4096/XXXXXXXXXXXXXXXX [E]`. También lo devuelve `gsb.establecer_clave_copias()`.
3. **Copia de seguridad de la clave privada:**
   `gpg --armor --export-secret-keys "VXG copias" > privada-copias-vxg.asc`. Está protegida por la
   frase de paso.

### Custodia (decisión organizativa de VXG; propuesta)

| Elemento                                                        | Dónde                                                                                                 | Quién                                          |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Clave privada, ejemplar 1                                       | Memoria USB cifrada o sobre cerrado, en el archivo de VXG                                             | Secretaría General                             |
| Clave privada, ejemplar 2                                       | Otra memoria USB, en otro lugar                                                                       | Una segunda persona autorizada                 |
| Frase de paso de la clave                                       | Gestor de contraseñas, **separada** de la clave                                                       | Una persona distinta de la que guarda la clave |
| Certificado de revocación (GnuPG lo crea en `openpgp-revocs.d`) | Junto al ejemplar 1                                                                                   | Secretaría General                             |
| Clave pública e identificador                                   | Base de datos (`gsb.copias_clave_publica`) y variable `GSB_COPIA_CLAVE_ID` de GitHub. No son secretos | Administración técnica                         |

- La clave privada **nunca** se sube a GitHub ni a Supabase, no se pega en un chat y no se envía por
  correo.
- `gsb.establecer_clave_copias()` rechaza una clave privada pegada por error, pero el editor SQL
  guarda el historial de consultas. **Pega solo el bloque `BEGIN PGP PUBLIC KEY BLOCK`.**
- **Renovación:** se establece la clave nueva y se actualiza `GSB_COPIA_CLAVE_ID`. La clave
  antigua se conserva **90 días** más, porque las copias anteriores solo se descifran con ella.
- **Pérdida de la clave privada:** las copias existentes son irrecuperables. Hay que generar una
  clave nueva cuanto antes. Por eso existen dos ejemplares en custodias independientes.

## Verificación diaria y prueba trimestral de restauración

**Cada día, en GitHub y sin secretos:** el paso «Verificar» comprueba:

- el SHA-256 del archivo;
- el SHA-256 de cada archivo frente al manifiesto;
- que la copia está completa;
- que cada archivo es un mensaje OpenPGP para la clave esperada, con RSA y protección de integridad
  (SEIPD).

Un byte alterado se detecta, también si alguien recalcula el `.sha256` (probado).

**Cada trimestre, fuera de GitHub y con la clave privada** (requisito organizativo; propuesta). Se
necesitan GnuPG, Node.js, una copia del repositorio y PostgreSQL local:

```bash
# 1. Descargar el artefacto de Actions (copia-gsb-<fecha>.tar y su .sha256) en una carpeta «copia»
# 2. Importar la clave privada (pide la frase de paso)
gpg --import privada-copias-vxg.asc
# 3. Restaurar en una base LOCAL y descifrar las fotos (DATABASE_URL local)
npm ci
GSB_COPIA_CLAVE_ID=XXXXXXXXXXXXXXXX node scripts/copias/copia-seguridad.mjs restaurar copia restaurado
```

- **Correcto:** «Copia RECUPERABLE», con las filas restauradas iguales a las de la copia en cada
  tabla y todas las fotos descifradas.
- **Después:** borrar `restaurado/` y la base `gsb_restauracion_copia`, y quitar la clave privada
  del ordenador (`gpg --delete-secret-keys`).
- La puede hacer VXG en su ordenador, o una sesión de trabajo que reciba la clave **solo para esa
  prueba**, con autorización expresa.

## Copias incompletas

Si falta una foto, porque la función no responde o se borró entre la lectura de la lista y la
descarga:

- `crear` termina con **2** y **no genera ningún archivo**;
- el flujo termina en **rojo** («Copia INCOMPLETA y RECHAZADA»);
- se reintenta al día siguiente;
- las copias anteriores siguen disponibles durante 90 días.

Tampoco se guarda nada si la base de datos cifra para una clave distinta de la esperada, si falta
la clave pública o si la verificación falla.

## Límites de memoria y almacenamiento (evaluación GSB-139)

**Medido en local (VERIFICADO; PostgreSQL 16, clave RSA 4096):**

| Prueba                                                                     | Resultado                                                                              |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 20 000 incidencias con contacto e historial (80 032 filas, 36 MB en disco) | Exportación cifrada en **0,7 s**: 52 partes, **3,8 MiB** (se comprime antes de cifrar) |
| Memoria del proceso de la copia (Node)                                     | **62 MiB** (lee 20 partes cada vez con un cursor)                                      |
| Una foto de 5 MiB (el máximo que admite `enviar-incidencia`)               | Cifrada en la base en **0,09 s**; 5,0 MiB (las fotos no se comprimen)                  |

**Base de datos:** cada parte de 2000 filas se construye y se cifra por separado. La memoria de
Supabase está acotada por el tamaño de una parte, no por el de la tabla. El resultado de la función
se acumula en el servidor y usa disco temporal si hace falta. Para el volumen previsto (centenares
o pocos miles de incidencias), es despreciable.

**Fotos (función `exportar-fotos`):**

- una foto por petición, de 5 MiB como máximo;
- memoria estimada por petición: unos 30 MB (la foto, su texto hexadecimal y el cifrado);
- tiempo **estimado**, no medido contra Supabase: alrededor de 1 s por petición, así que 1000 fotos
  serían unos 17 minutos. El trabajo tiene un límite de 60 minutos.

**Almacenamiento en GitHub:**

- cada copia contiene **todas** las fotos;
- volumen total ≈ 90 copias × (fotos + datos);
- ejemplo: con 300 MiB de fotos son unos **27 GiB** de artefactos.

**Riesgo y propuesta:** el registro de cada copia indica su tamaño. Si una copia supera unos
**500 MiB**, conviene que la dirección decida entre reducir la retención, copiar las fotos solo una
vez por semana o hacer copias incrementales (las fotos no cambian). Hoy el volumen es mínimo: no
hay fotos publicadas.

**NO VERIFICADO (requiere el proyecto real o la documentación oficial, inaccesible desde este
entorno):**

- los límites de la función en el plan gratuito (memoria, tiempo, tamaño de la petición a
  PostgREST con una foto de 5 MiB en hexadecimal, unos 10 MiB);
- la conexión de `gsb_copias` a través del pooler de Supabase;
- `pgcrypto` en el PostgreSQL de Supabase (verificado en local con la versión 16; en el CI se
  prueba con la 15 y la 17);
- las cuotas de artefactos de GitHub para repositorios públicos.

## Seguridad

- **Entorno `copias-seguridad`**, restringido a `main`: ningún flujo de otra rama lee sus secretos.
- **Cada secreto solo en su paso:**
  - «Crear» recibe la conexión y la clave de la función;
  - «Verificar» no recibe ninguno;
  - la comprobación inicial solo sabe si existen;
  - ni `npm ci` (con `--ignore-scripts`), ni `checkout` (sin credenciales persistidas), ni
    `setup-node`, ni la subida del artefacto los reciben.
- **Si se filtrara un secreto:**
  - `GSB_COPIA_DB_URL` solo da acceso a texto cifrado, recuentos y huellas. No permite leer ni
    escribir ninguna tabla;
  - `GSB_COPIA_FOTOS_CLAVE` solo permite obtener fotos **cifradas**, y solo si se conoce su huella.
  - En los dos casos se renuevan sin tocar los datos.
- **Registros sin datos personales:** solo recuentos y huellas. Los errores se limpian (`sanear`).
- **No incluye las cuentas del equipo** (esquema `auth`): ni contraseñas ni **secretos TOTP**, que
  nunca se exportan.

## Activación (NO AUTORIZADA; requiere autorización expresa de la dirección)

Orden previsto. Chrome en Android con «Versión para ordenador», salvo el paso 3. **No pegues ningún
secreto ni la clave privada en el chat ni en el repositorio.**

1. **Migraciones en producción:** `20261207100000` con el SQL manual 10
   (`docs/procedimiento-sql-10.md`) y, después, `20261208100000`. Esta segunda necesita **su propio
   SQL manual**, con las mismas garantías del 10. Se preparará cuando se autorice.
2. **Función `exportar-fotos`:**
   - desplegarla con `verify_jwt = false`, porque se protege con su propia clave, como
     `purgar-archivos`;
   - en Supabase → **Edge Functions → Secrets**, crear `GSB_COPIA_FOTOS_CLAVE` con un valor
     aleatorio de 40 caracteres o más, guardado en el gestor de contraseñas.
3. **Clave de VXG:** generarla y custodiarla según §«La clave de VXG», en un ordenador.
4. **Clave pública en la base de datos:** en el SQL Editor, ejecutar
   `select gsb.establecer_clave_copias($$<pega aquí el bloque PUBLIC KEY completo>$$);`. Debe
   devolver el identificador de la subclave.
5. **Credencial `gsb_copias`:**
   - ejecutar `select gsb.activar_credencial_copias();` y copiar el resultado al gestor de
     contraseñas (no se vuelve a mostrar);
   - pulsar **Connect → Session pooler** y montar
     `postgresql://gsb_copias.gfijpxokvfbekuqxyjgm:<clave>@…:5432/postgres`.
6. **GitHub** → **Settings → Environments → copias-seguridad**:
   - secretos `GSB_COPIA_DB_URL` (la URI del paso 5) y `GSB_COPIA_FOTOS_CLAVE` (la del paso 2);
   - **variable** `GSB_COPIA_CLAVE_ID`: el identificador del paso 4, que no es secreto.
7. **Privacidad:** antes de la primera copia, actualizar en una PR, con autorización, el texto
   «Por ahora no se guardan en GitHub copias de seguridad…». Debe decir que GitHub guarda copias
   **cifradas** que no puede descifrar y que la clave la custodia VXG.
8. **Primera copia:** **Actions → Copia de seguridad → Run workflow**, en la rama `main`. Comunicar
   solo el enlace de la ejecución.
9. **Primera prueba de restauración** (§«Prueba trimestral»), antes de dar las copias por buenas.

**Desactivar:** basta con borrar el secreto `GSB_COPIA_FOTOS_CLAVE` de la función, o cualquiera de
los del entorno. Para retirar la credencial:
`alter role gsb_copias nologin;`.

## Recuperación (solo ante una pérdida real y con autorización expresa)

1. **Datos:** `restaurar` (§«Prueba trimestral») deja los datos en la base local
   `gsb_restauracion_copia`. Para llevarlos a un proyecto (con autorización), se vuelcan con
   `pg_dump --data-only --schema=gsb gsb_restauracion_copia` y se cargan en una base con todas las
   migraciones aplicadas y las tablas de `gsb` vacías, con `session_replication_role = replica`.
2. **Fotografías:** `restaurado/fotos/fotos-cuarentena/` y `restaurado/fotos/fotos-publicas/`, con
   la **misma ruta** que en Storage. Se suben a los buckets del mismo nombre desde el panel de
   Supabase (Storage) o con su API, conservando la ruta.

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

## Pruebas (VERIFICADO en local; también se ejecutan en el CI)

- **`tests/db/copias-cifradas.test.ts`**, con claves OpenPGP generadas en la prueba:
  - `establecer_clave_copias`: solo la propietaria; rechaza claves privadas, sin subclave de
    cifrado, de curva elíptica y texto; deja auditoría;
  - `gsb_copias`: no lee **ninguna** tabla ni vista de `gsb` ni nada de `auth` o `api`; no tiene
    privilegios, políticas ni privilegios por defecto;
  - exportar sin clave falla; con ella, cada fila descifrada coincide con la original, y en claro
    no viaja nada de las filas;
  - funciones del servidor: solo `service_role`, huella opaca correcta, foto cifrada descifrable y
    límite de tamaño;
  - **de principio a fin** con el script, que usa un sustituto local de `exportar-fotos` con las
    mismas funciones de la base de datos:
    - `crear` con éxito;
    - `verificar` **sin clave privada ni base de datos**;
    - `restaurar`, con el **contenido idéntico** tabla a tabla (no solo el número de filas) y las
      fotos idénticas;
    - sin datos personales en los registros ni en el `.tar`;
  - rechazos:
    - byte alterado, con o sin el `.sha256` recalculado;
    - otra clave en la base de datos;
    - foto que falta, o falta la clave de la función: código 2 y ningún archivo;
    - parte de una tabla que falta.
- **`tests/unit/copias.test.ts`:**
  - lectura de cabeceras OpenPGP, en los dos formatos, con los rechazos de cifrado simétrico,
    curva elíptica, sin integridad y truncado;
  - validación de la estructura, rutas seguras, manifiesto y `sanear`;
  - flujo de GitHub: sin S3, sin frase y sin restauración en claro; secretos solo en «Crear»;
    copias incompletas sin artefacto.
- **`tests/unit/funciones-servidor.test.ts`** (`exportar-fotos`):
  - desactivada sin secreto;
  - clave incorrecta, método no permitido y huellas no válidas;
  - el orden de las llamadas: base de datos, Storage, cifrado;
  - 404 y 502 sin rutas;
  - rechazo de buckets y rutas inesperados, como `../`.
- **`tests/db/conservacion-copias.test.ts`:** `gsb_copias` ya no lee las tablas.

## Historial

- **GSB-106 / GSB-124:** `pg_dump` con `gsb_copias` (lectura), fotos con claves S3, cifrado
  simétrico con frase y restauración diaria en el ejecutor.
- **GSB-131:** **suspendido** por las claves S3 globales y los datos en claro en GitHub (GSB-129).
  El flujo solo se ejecutó una vez (06/12/2026), sin configurar: **nunca copió datos**.
- **GSB-139:** propuesta D desarrollada (ADR-0022), sin activar.
