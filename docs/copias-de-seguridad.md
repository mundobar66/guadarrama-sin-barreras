# Copias de seguridad cifradas en origen (P-41 · GSB-139, propuesta D de GSB-132)

> **DESARROLLADAS Y SIN ACTIVAR (GSB-139, GSB-148).** La dirección autorizó desarrollar la propuesta
> D, pero **no activarla en producción**. Hasta una autorización expresa:
>
> - ~~no se aplica en producción la migración `20261208100000`~~ **aplicada y verificada en
>   producción (SQL 10 y SQL 13, GSB-164, 06/12/2026)**: `gsb_copias` no lee ninguna tabla y sigue
>   sin poder iniciar sesión;
> - no se despliega la función `exportar-fotos`;
> - no se establece la clave pública;
> - no se activa la credencial `gsb_copias`;
> - no se añaden secretos al entorno `copias-seguridad` de GitHub.
>
> Sin esa configuración, el flujo termina en verde con el aviso «Copias sin activar» y no lee ningún
> dato. **No se crean claves S3** (GSB-131).

El plan gratuito de Supabase **no ofrece copias de seguridad gestionadas**. La solución está pensada
para no tener coste (GitHub Actions en un repositorio público) y no necesita ningún ordenador
encendido. Las cuotas aplicables **no están verificadas** desde este entorno: §«Cuotas y límites de
los planes gratuitos (GSB-204)».

**Activación expresa (GSB-204).** El flujo solo copia si se cumplen a la vez:

- existe la variable del repositorio `GSB_COPIAS = activadas`;
- la configuración del entorno está completa;
- Privacidad ya declara las copias (`copiasCifradasDesde` en `src/config/legal.ts`).

Una configuración a medias termina en **rojo**: añadir los secretos por error no activa nada. La
decisión está en `scripts/copias/activacion.mjs`, probada en `tests/unit/copias.test.ts`.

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

### Cuatro niveles distintos (GSB-148)

| Nivel                                    | Dónde y cuándo                        | Qué demuestra                                                                                                                                                                                                                       | Qué **no** demuestra                                                                    |
| ---------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1. Comprobación de resúmenes             | GitHub, cada día, sin secretos        | El `.tar` y cada archivo coinciden con su SHA-256 y con el manifiesto; la copia está **completa** (todas las partes y fotos, nada de más)                                                                                           | Que el contenido esté cifrado ni que se pueda descifrar                                 |
| 2. Comprobación estructural              | GitHub, cada día, sin secretos        | Cada archivo **tiene la forma** de un mensaje OpenPGP para la clave esperada: PKESK v3 con RSA de 4096 bits y longitudes coherentes, seguido solo de SEIPD v1 (MDC), sin truncar, sin datos de más y sin texto en claro reconocible | **Que esté cifrado de verdad**: un bloque con forma válida y bytes aleatorios la supera |
| 3. Validación criptográfica (descifrado) | Fuera de GitHub, con la clave privada | GnuPG descifra con la subclave esperada (`ENC_TO`, `DECRYPTION_OKAY`) y la integridad es correcta (`GOODMDC`)                                                                                                                       | —                                                                                       |
| 4. Restauración efectiva                 | Fuera de GitHub, con la clave privada | Las filas restauradas en una base local coinciden con el manifiesto tabla a tabla y todas las fotos se descifran en su ruta                                                                                                         | —                                                                                       |

**Límite del inspector (GSB-148).** El nivel 2 no tiene la clave privada y **no puede acreditar
garantías criptográficas**. Rechaza los bloques falsos detectados por Work (material RSA de 8 bits,
versión SEIPD 7, contenido `PRUEBA_SIN_CIFRAR`), los truncados, los de longitud parcial
incoherente y los que contienen texto en claro, pero solo los niveles 3 y 4 (orden `restaurar`)
prueban que la copia está cifrada y es recuperable. Por eso la prueba trimestral es obligatoria y
la primera copia no se da por buena hasta pasarla.

Un byte alterado se detecta, también si alguien recalcula el `.sha256` (probado).

### Prueba trimestral de restauración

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

Instrucciones completas para Work (GSB-148). Chrome en Android con «Versión para ordenador», salvo
la generación de la clave y la prueba de restauración, que necesitan un ordenador. **No pegues
ningún secreto ni la clave privada en el chat, en el repositorio ni en una incidencia.** Comunica
solo tablas de resultados, identificadores públicos y enlaces de ejecuciones. Los nombres de menús
de Supabase y de Kleopatra **no están verificados**: si no coinciden, describe lo que ves y no
improvises.

**Condiciones:** la clave privada nunca está en GitHub ni en Supabase; no se usan claves S3; no
se procesan datos personales en claro en GitHub; plan gratuito, sin contratar nada; retención
inicial de **90 días**, revisando la capacidad cuando una copia se acerque a **500 MiB**.

### Paso 0. Estado y limpieza del sistema anterior

1. GitHub → **Settings → Environments → copias-seguridad**: comprueba que **no existen** los
   secretos `GSB_COPIA_FRASE`, `GSB_COPIA_S3_ID` ni `GSB_COPIA_S3_CLAVE`. Si existe alguno, bórralo.
   El flujo falla a propósito mientras existan.
2. Si alguna vez se crearon claves S3 en Supabase (**Storage → Settings → S3 Access Keys**),
   **revócalas**. Son globales.
3. Ejecuta **11** y **14**. Tras GSB-164 deben decir `APLICADA + CIFRADO EN ORIGEN
(20261208100000)` y `APLICADA`, con la fila 11 de 14 en «sin establecer».
4. Ejecuta **16** (consistencia de fotos). Debe decir `COHERENTE`. Con producción tal como la
   describió Work (4 fotos rechazadas en cuarentena y ninguna pública), la fila 2 debe ser `4 / 0`.
   Si dice `INCOHERENTE` o `REVISAR`, **detente**: todas las copias se rechazarían o hay un archivo
   público inesperado.

### Paso 1. Migraciones (orden obligatorio) · **HECHO (GSB-164)**

1. **SQL 10** ([procedimiento-sql-10.md](procedimiento-sql-10.md)). Deja `gsb_copias` **sin
   inicio de sesión**. **No** ejecutes `gsb.activar_credencial_copias()` en este punto.
2. **SQL 13** ([procedimiento-sql-13.md](procedimiento-sql-13.md)) inmediatamente después.
   `gsb_copias` deja de leer las tablas.
3. Comprobación: 11 → `APLICADA + CIFRADO EN ORIGEN (20261208100000)`; 14 → `APLICADA`, con la
   fila 11 en «sin establecer».

### Paso 2. Clave RSA 4096 de VXG (en un ordenador; segura)

Sigue §«La clave de VXG».

**Opción recomendada en Windows (GSB-204).** Con Gpg4win instalado, abre PowerShell en la carpeta
donde esté `scripts/windows/copias-vxg.ps1`. Se descarga del repositorio y no contiene secretos.
Después:

1. `powershell -ExecutionPolicy Bypass -File .\copias-vxg.ps1 generar -Destino E:\claves-vxg`, con la
   letra de la memoria USB que corresponda.
2. GnuPG pide la frase de paso en **su propia ventana**: nunca en la consola ni en un parámetro.
3. Resultado:
   - la clave pública y una copia de la privada quedan en la carpeta indicada;
   - se comprueba que la clave es «RSA y RSA» de 4096 bits;
   - se muestra el identificador de la subclave de cifrado.
4. Para comprobar una clave pública: `… copias-vxg.ps1 comprobar-clave -Clave .\clave-publica-copias-vxg.asc`.
   Rechaza las claves privadas y las de curva elíptica.

Después, sigue con los puntos 4 a 6: segundo ejemplar, prueba de recuperación y borrado.

**Verificado en local:** PowerShell 7.4.6 y GnuPG 2.4.4 en Linux, con una clave de prueba; `pgcrypto`
aceptó la clave y dio el mismo identificador. **No verificado** en Windows PowerShell 5.1 ni con
Gpg4win: el script está escrito para ser compatible con ambos.

**Alternativa con la línea de órdenes de GnuPG:**

1. `gpg --full-generate-key` → «(1) RSA and RSA» → **4096** → caducidad según VXG → nombre «VXG
   copias Guadarrama sin barreras» → frase de paso **larga** (6 palabras o más), escrita solo en el
   gestor de contraseñas.
2. Comprueba la estructura: `gpg --list-keys --keyid-format long "VXG copias"` debe mostrar
   `pub rsa4096/…` y `sub rsa4096/XXXXXXXXXXXXXXXX [E]`. El `XXXXXXXXXXXXXXXX` de la línea `sub … [E]`
   es el **identificador de la subclave de cifrado**.
3. Exporta la clave pública: `gpg --armor --export "VXG copias" > clave-publica-copias-vxg.asc`.
4. Exporta la clave privada **dos veces**, a dos memorias USB distintas:
   `gpg --armor --export-secret-keys "VXG copias" > privada-copias-vxg.asc`. Guarda con el primer
   ejemplar el certificado de revocación (carpeta `openpgp-revocs.d` de GnuPG).
5. **Prueba de recuperación de la clave, antes de seguir:** en otro ordenador, o tras borrar la
   clave del primero, importa un ejemplar (`gpg --import privada-copias-vxg.asc`), cifra y descifra
   un texto de prueba:
   `echo PRUEBA | gpg -e -r XXXXXXXXXXXXXXXX | gpg -d`. Debe pedir la frase y mostrar `PRUEBA`.
   Repite con el segundo ejemplar.
6. Borra la clave privada del ordenador de trabajo (`gpg --delete-secret-keys "VXG copias"`), salvo
   que VXG decida que ese ordenador forma parte de la custodia.

Custodia: §«Custodia». Quién guarda cada ejemplar y la frase lo decide VXG; no se inventan nombres.

### Paso 3. Clave pública en la base de datos

En el SQL Editor, pega **solo** el bloque `-----BEGIN PGP PUBLIC KEY BLOCK----- … END …`:

```sql
select gsb.establecer_clave_copias($$-----BEGIN PGP PUBLIC KEY BLOCK-----
…
-----END PGP PUBLIC KEY BLOCK-----$$);
```

Debe devolver el identificador de la subclave del paso 2.5. Si devuelve «ABORTADO…», la clave no
es «RSA y RSA» o no es pública: no sigas. Comprueba con 14: fila 11 «establecida: XXXXXXXXXXXXXXXX
(…)».

### Paso 4. Función `exportar-fotos` y su secreto

1. Genera una clave aleatoria de 40 caracteres o más **en el gestor de contraseñas** (generador de
   contraseñas, sin símbolos raros). Es `GSB_COPIA_FOTOS_CLAVE`.
2. Supabase → **Edge Functions → Secrets**: crea `GSB_COPIA_FOTOS_CLAVE` con ese valor.
3. Despliega la función `supabase/functions/exportar-fotos/index.ts` con **verificación de JWT
   desactivada** (se protege con su propia clave, como `purgar-archivos`). Desde el teléfono, el
   panel permite crear una función pegando el código (**Edge Functions → Deploy a new function →
   Via Editor**; NO VERIFICADO): nombre exacto `exportar-fotos`, contenido del archivo **Raw** de
   `main`, y en su configuración, desactivar **Verify JWT**. Desde un ordenador, con la CLI:
   `supabase functions deploy exportar-fotos --project-ref gfijpxokvfbekuqxyjgm --no-verify-jwt`.
4. Comprobación sin datos: la función solo responde a `POST` con la cabecera correcta y una huella
   existente. Una petición `GET` a `https://gfijpxokvfbekuqxyjgm.supabase.co/functions/v1/exportar-fotos`
   debe responder **405** (con «Verify JWT» activado respondería 401: revisa el ajuste). No hagas
   pruebas con fotos reales fuera del flujo.

### Paso 5. Credencial `gsb_copias` (solo ahora)

1. En el SQL Editor: `select gsb.activar_credencial_copias();`. Solo funciona con la clave pública
   establecida y sin lectura de tablas; si no, «ABORTADO…». Copia el resultado **directamente al
   gestor de contraseñas**: no se vuelve a mostrar.
2. Supabase → **Connect → Session pooler**: copia la URI y sustituye el usuario por
   `gsb_copias.gfijpxokvfbekuqxyjgm` y la contraseña por la del punto anterior:
   `postgresql://gsb_copias.gfijpxokvfbekuqxyjgm:<clave>@<host-del-pooler>:5432/postgres`.
   Guárdala en el gestor. (NO VERIFICADO: que el pooler acepte el rol; si falla, la primera copia lo
   dirá y no se habrá guardado nada.)
3. Comprueba con 14: fila 10 «ACTIVADO»; fila 99 sigue en `APLICADA`.

### Paso 6. GitHub: secretos y variable

GitHub → **Settings → Environments → copias-seguridad** (restringido a `main`):

- secreto `GSB_COPIA_DB_URL`: la URI del paso 5;
- secreto `GSB_COPIA_FOTOS_CLAVE`: el mismo valor del paso 4;
- **variable** (no secreto) `GSB_COPIA_CLAVE_ID`: el identificador de la subclave.

Ningún otro secreto. Nunca la clave privada ni su frase.

A partir de aquí, la ejecución diaria termina en **rojo** con «falta la activación expresa». Es
intencionado (GSB-204): la configuración ya existe, pero todavía no hay activación. Sigue con los
pasos 7 y 8 sin demora.

### Paso 7. Privacidad

El texto ya está preparado (GSB-204):

- GitHub guarda copias **cifradas** en origen, que no puede descifrar, durante **90 días**;
- la clave privada la custodia **exclusivamente VXG**.

Mientras `copiasCifradasDesde` sea `null`, dice que **por ahora no se hacen**. Antes de la primera
copia, una PR autorizada pone en `copiasCifradasDesde` (`src/config/legal.ts`) la fecha de inicio. Se
fusiona y se despliega; sin ese cambio, el flujo se niega a copiar.

### Paso 8. Primera copia real

1. **Activación expresa:** GitHub → **Settings → Secrets and variables → Actions → Variables → New
   repository variable**: `GSB_COPIAS` = `activadas`. Después, **Actions → Copia de seguridad →
   Run workflow**, rama `main`.
2. Resultado esperado en el registro, sin datos personales:
   - «Credencial: sin lectura de tablas (solo exportación cifrada)»;
   - número de tablas, partes y filas, y número de fotos (con los datos actuales, 4);
   - «Copia completa»; «Comprobación estructural: forma OpenPGP (RSA 4096, SEIPD v1)»;
   - «Validación criptográfica y restauración: NO realizadas aquí»;
   - tamaño de la copia y duración (anótalos: son los **límites efectivos** medidos).
3. Si termina en rojo con «INCOMPLETA», ejecuta 16 y comunica su tabla. Si falla por otra causa,
   comunica solo el mensaje de error.
4. Comunica el enlace de la ejecución.

### Paso 9. Validación criptográfica y restauración (obligatoria antes de dar las copias por buenas)

En un ordenador, con un ejemplar de la clave privada: §«Prueba trimestral de restauración».
Resultado esperado: GOODMDC en cada archivo, «Copia RECUPERABLE», filas iguales tabla a tabla y las
4 fotos descifradas. Después, borra la carpeta restaurada, la base local y la clave privada del
ordenador. Hasta superar este paso, **las copias no se consideran verificadas**.

**Verificación en Windows, sin PostgreSQL (nivel 3, GSB-204).** Descarga el artefacto
(`copia-gsb-<fecha>.tar` y su `.sha256`), importa la clave privada en Kleopatra y ejecuta:

`powershell -ExecutionPolicy Bypass -File .\copias-vxg.ps1 verificar -Copia .\copia-gsb-<fecha>.tar`

El script hace cuatro comprobaciones:

- el SHA-256 del archivo;
- el manifiesto completo, sin archivos de más ni de menos;
- el SHA-256 de cada archivo;
- el descifrado de cada parte y cada foto, exigiendo `ENC_TO` con la clave esperada,
  `DECRYPTION_OKAY` y `GOODMDC`.

Borra lo descifrado al terminar y no usa la red. La restauración completa en una base de datos
(nivel 4) sigue haciéndose con `copia-seguridad.mjs restaurar`.

### Límites efectivos a comprobar

| Límite                                                   | Cómo se comprueba                                                      | Estado        |
| -------------------------------------------------------- | ---------------------------------------------------------------------- | ------------- |
| Tamaño máximo de foto (6 MiB)                            | Consulta 16, fila 7                                                    | Paso 0        |
| Memoria y tiempo de `exportar-fotos` en el plan gratuito | Primera copia (duración por foto); documentación de Supabase           | NO VERIFICADO |
| Petición a PostgREST con una foto de 5 MiB (≈10 MiB hex) | Primera copia con la foto más grande                                   | NO VERIFICADO |
| Duración total (límite del trabajo: 60 min)              | Registro de la primera copia                                           | NO VERIFICADO |
| Almacenamiento de artefactos (90 copias)                 | Tamaño de la primera copia × 90; revisar a partir de 500 MiB por copia | NO VERIFICADO |

### Desactivar

Borrar la variable `GSB_COPIAS` detiene las copias al momento (GSB-204). El flujo pasa a terminar en
rojo, «falta la activación expresa», mientras queden secretos. Borrar también los secretos del
entorno lo deja en verde, «Copias sin activar». Borrar el secreto `GSB_COPIA_FOTOS_CLAVE` de la
función impide además que se lea ninguna foto. Para retirar la credencial: `alter role gsb_copias nologin;`. Para
deshacer la migración: SQL 15.

### Cuotas y límites de los planes gratuitos (GSB-204)

**VERIFICADO desde esta sesión** (API de GitHub, 09/12/2026):

- el repositorio es **público**;
- el flujo «Copia de seguridad» está **activo** y se ha ejecutado tres veces por calendario (06,
  07 y 08/12/2026), siempre en verde y «sin activar»;
- el repositorio tiene 154 artefactos, todos de CI.

**NO VERIFICADO:** la documentación oficial de GitHub y de Supabase no es accesible desde este
entorno, y no se han pedido permisos de red nuevos (GSB-184). No se anotan cifras de memoria.

| Comprobación pendiente                                                        | Quién y cómo                                                                                                 |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Actions y almacenamiento de artefactos gratuitos en repositorios públicos     | Dirección o titular: GitHub → Settings → Billing and plans (cuenta `mundobar66`) y documentación de GitHub   |
| Retención máxima de artefactos (el flujo pide 90 días)                        | Titular: Settings → Actions → General → «Artifact and log retention»; debe permitir 90 días                  |
| Desactivación automática de flujos programados en repositorios sin actividad  | Documentación de GitHub; si ocurre, Actions → Copia de seguridad → «Enable workflow»                         |
| Límites del plan gratuito de Supabase (base de datos, almacenamiento, salida) | Segunda sesión: `search_docs` del MCP de Supabase y panel _Usage_; anotar el uso actual frente a cada límite |
| Memoria, tiempo y tamaño de petición de `exportar-fotos` (Edge Functions)     | Segunda sesión: `search_docs` («Edge Functions limits») y registro de la primera copia                       |
| Pausa del proyecto gratuito por inactividad                                   | Segunda sesión: documentación. La recepción abierta genera actividad, pero no consta que eso evite la pausa  |

Tráfico que generan las copias en Supabase: cada copia descarga **todas** las fotos una vez a
través de `exportar-fotos`. Con el volumen actual es despreciable, pero cuenta como tráfico de salida.
Hay que vigilarlo cuando crezca el número de fotos (§«Límites de memoria y almacenamiento»).

### pg_net (no afecta a las copias)

Work confirmó que **pg_net no está instalado** en producción. Las copias no lo necesitan (las
ejecuta GitHub). Sí lo necesitaría una activación futura de la purga de archivos (`purgar-archivos`
llamada desde pg_cron); eso es otra autorización.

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
  - **regresión GSB-148:** el bloque falso de Work (RSA de 8 bits, SEIPD v7, `PRUEBA_SIN_CIFRAR`)
    se rechaza; también versiones, algoritmos y tamaños RSA incorrectos, longitudes incoherentes,
    longitudes parciales truncadas o con un primer tramo menor de 512 bytes, datos de más, paquetes
    adicionales, longitud indeterminada y texto en claro;
  - el flujo falla si existen secretos del sistema anterior;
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
- **GSB-148:** `activar_credencial_copias` no activa sin clave ni con lectura de tablas; el script
  rechaza una credencial que pueda leer en claro (código 1, ningún archivo); la prueba de principio
  a fin usa un rol de inicio de sesión que hereda `gsb_copias`, como en producción.
- **`tests/db/sql-manual-13.test.ts`:** SQL 13, 14, 15 y 16 ([procedimiento-sql-13.md](procedimiento-sql-13.md)).

## Historial

- **GSB-106 / GSB-124:** `pg_dump` con `gsb_copias` (lectura), fotos con claves S3, cifrado
  simétrico con frase y restauración diaria en el ejecutor.
- **GSB-131:** **suspendido** por las claves S3 globales y los datos en claro en GitHub (GSB-129).
  El flujo solo se ejecutó una vez (06/12/2026), sin configurar: **nunca copió datos**.
- **GSB-139:** propuesta D desarrollada (ADR-0022), sin activar.
- **GSB-148:** corregido el inspector estructural (aceptaba bloques falsos); separados los cuatro
  niveles de comprobación; protecciones contra la activación del sistema anterior; SQL manual 13,
  14, 15 y 16; instrucciones completas de activación.
