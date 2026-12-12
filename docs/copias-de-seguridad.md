# Copias de seguridad cifradas en origen (P-41 · GSB-139, propuesta D de GSB-132)

> **PREPARADAS, SIN ACTIVAR (GSB-215/216, 10/12/2026).** Evidencia de producción GSB-212,
> 09/12: SQL 10/13 aplicados; `gsb_copias` NOLOGIN y sin lectura de tablas; sin clave pública.
> `exportar-fotos` **ya desplegada y cotejada**: no se repite el despliegue. Sin secreto de función,
> rechaza peticiones sin entregar datos. No hay copia real ni prueba de restauración VXG acreditada.
> No se activan automatismos, secretos ni credenciales con esta preparación. Sin claves S3.

La solución utiliza un runner estándar de GitHub en el repositorio público, con almacenamiento
sujeto a cuota compartida. **No se garantiza coste cero por el mero hecho de ser público.**
Ver la medición, los límites oficiales y lo que falta acreditar en «Cuotas» más abajo.
No se contrata ningún servicio. Las copias diarias no necesitan un ordenador permanentemente
encendido; la generación/custodia de la clave y la primera restauración completa sí requieren
un equipo seguro de VXG. El ordenador apagado del titular no se usa desde Work.

**Activación expresa (GSB-204).** El flujo solo copia si se cumplen a la vez:

- existe el modo explícito de `GSB_COPIAS`: `ensayo` solo para ejecución manual autorizada en `main`,
  o `activadas` para el calendario, después de la validación y autorización finales;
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

Procedimiento completo y acta de resultados en [`restauracion-operativa.md`](restauracion-operativa.md).
Se ejecuta fuera de GitHub y del navegador en la nube, en un ordenador seguro de VXG, con la clave
privada y PostgreSQL desechable local. No se entrega la clave a Work ni a otros chats.

`restaurar` exige `DATABASE_URL` explícita a `127.0.0.1` o `[::1]`, base de conexión `postgres`,
sin parámetros de conexión ni fragmentos. El directorio de salida debe ser nuevo y sin enlaces;
la base fija `gsb_restauracion_copia` debe estar ausente. Si existe, se detiene **sin borrarla**.
La lista de migraciones debe coincidir con la del manifiesto. No sustituir estas comprobaciones
por un cambio de nombre o por borrar destinos que no se hayan identificado como desechables.

La primera copia no se da por recuperable hasta superar descifrado (nivel 3) y restauración
(nivel 4), con recuentos iguales tabla a tabla y todas las fotografías verificadas. Después se
limpian solo el destino y la base de ensayo, preservando la custodia independiente de VXG.
Una prueba sintética en desarrollo no acredita la primera restauración real de VXG.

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

**Riesgo de cuota (GSB-216):** no esperar a que una sola copia alcance 500 MiB: hay que presupuestar
las 90 copias, los artefactos de CI y el resto de Actions/Packages de la cuenta. El límite efectivo
por copia puede ser de pocos MB. Antes de activar, medir la primera copia en una intervención
controlada y acreditar capacidad para toda la retención; cualquier cambio de frecuencia o retención
requiere decisión y documentación coherente en Privacidad.

**Pendiente de ensayo real:**

- los límites de la función en el plan gratuito (memoria, tiempo, tamaño de la petición a
  PostgREST con una foto de 5 MiB en hexadecimal, unos 10 MiB);
- la conexión de `gsb_copias` a través del pooler de Supabase;
- el rendimiento efectivo con una foto máxima en producción; `pgcrypto` 1.3 sí consta instalado
  en GSB-212. Los límites oficiales y las cuotas de cuenta se distinguen en la sección «Cuotas».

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
inicial prevista de **90 días**, condicionada a capacidad compartida suficiente para toda la retención.
No activar el calendario antes de la primera restauración real aprobada. La rama GSB-215 prepara
`GSB_COPIAS=ensayo`: únicamente `workflow_dispatch` sobre `refs/heads/main`, con Privacidad y toda
la configuración, puede crear una copia. En ese modo, `schedule` devuelve `activa=false` y declara
«calendario deshabilitado»; eventos desconocidos y ramas distintas fallan cerrados. No está
configurado ni usado en producción. Revisar y fusionar el cambio antes de autorizar la primera copia.

### Paso 0. Estado y limpieza del sistema anterior

1. GitHub → **Settings → Environments → copias-seguridad**: comprueba que **no existen** los
   secretos `GSB_COPIA_FRASE`, `GSB_COPIA_S3_ID` ni `GSB_COPIA_S3_CLAVE`. Si existe alguno, bórralo.
   El flujo falla a propósito mientras existan.
2. Si alguna vez se crearon claves S3 en Supabase (**Storage → Settings → S3 Access Keys**),
   **revócalas**. Son globales.
3. Usa únicamente **11/14 corregidos y revisados**, con identidad externa previa; los antiguos
   dependen de incidencias borradas. No ejecutar SQL 10 ni 13 otra vez. Tras GSB-164 deben decir `APLICADA + CIFRADO EN ORIGEN
(20261208100000)` y `APLICADA`, con la fila 11 de 14 en «sin establecer».
4. Ejecuta **16** (consistencia de fotos). Debe decir `COHERENTE`. Con producción tal como la
   describió Work en GSB-212 (0 fotos), la fila 2 debe ser `0 / 0`; volver a contar al activar,
   porque la recepción está abierta y los recuentos pueden haber cambiado.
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
Análisis estático con PSScriptAnalyzer 1.24.0 y los perfiles de compatibilidad de Windows PowerShell 5.1
(GSB-205): sin incompatibilidades, solo avisos de estilo. Para extraer la copia, el script usa el `tar.exe` de
Windows (`System32`) antes que cualquier otro y avisa con claridad si falta.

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

**Despliegue HECHO y cotejado (GSB-212). No repetir ni cambiar sus protecciones.**
SHA-256 del código cotejado: `a0073674bace9aecea321e9b6396aaebc3262b62e546330bb1d45a6bca35da39`.
La configuración existente utiliza su propia clave; no se modificó Verify JWT.
Sin clave: GET 405, POST sin clave o con clave de prueba incorrecta 503, sin datos y con `no-store`.

Cuando exista autorización, clave pública y custodia acreditadas: generar `GSB_COPIA_FOTOS_CLAVE`
solo en un gestor seguro y transferirla privadamente a Supabase y GitHub. Nunca copiarla al chat,
resultado SQL, captura o repositorio. Si no hay transferencia privada posible desde Android, aplazar.

### Paso 5. Credencial `gsb_copias` (solo ahora)

1. La función `gsb.activar_credencial_copias()` devuelve una contraseña. **No ejecutarla mediante
   un canal que exponga resultados al chat o al historial de la sesión.** Con autorización,
   emplear una sesión privada del titular, con traslado directo al gestor y sin capturas. Requiere
   clave pública y ausencia de lectura de tablas. Si no puede custodiarse privadamente, detenerse.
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

Sin un modo explícito, la configuración parcial termina en **rojo**, sin copiar. Para preparar
el ensayo autorizado tras revisar/fusionar esta rama, `GSB_COPIAS=ensayo` mantiene el calendario
sin copiar mientras se completan los pasos. Esto no sustituye la autorización ni las restantes
guardas de la ejecución manual. No utilizar `activadas` durante esa preparación.

### Paso 7. Privacidad

El texto ya está preparado (GSB-204):

- GitHub guarda copias **cifradas** en origen, que no puede descifrar, durante **90 días**;
- la clave privada la custodia **exclusivamente VXG**.

Mientras `copiasCifradasDesde` sea `null`, dice que **por ahora no se hacen**. Antes de la primera
copia, una PR autorizada pone en `copiasCifradasDesde` (`src/config/legal.ts`) la fecha de inicio. Se
fusiona y se despliega; sin ese cambio, el flujo se niega a copiar.

### Paso 8. Primera copia real manual (sin calendario)

1. Solo tras revisión/fusión del modo de ensayo, custodia, cuota, configuración y autorización
   concreta: variable del repositorio `GSB_COPIAS=ensayo`. **Actions → Copia de seguridad →
   Run workflow**, rama `main`. No cambiarla a `activadas`; el calendario permanece sin copiar.
2. Resultado esperado en el registro, sin datos personales:
   - «Credencial: sin lectura de tablas (solo exportación cifrada)»;
   - número de tablas, partes y filas, y número de fotos (recuentos obtenidos inmediatamente antes);
   - «Copia completa»; «Comprobación estructural: forma OpenPGP (RSA 4096, SEIPD v1)»;
   - «Validación criptográfica y restauración: NO realizadas aquí»;
   - tamaño de la copia y duración (anótalos: son los **límites efectivos** medidos).
3. Si termina en rojo con «INCOMPLETA», ejecuta 16 y comunica su tabla. Si falla por otra causa,
   comunica solo el mensaje de error.
4. Comunica el enlace de la ejecución. Mantener el modo `ensayo` después de crear el artefacto:
   descargarlo, validar y restaurar según el paso 9. Solo tras éxito real y autorización expresa
   se propone `GSB_COPIAS=activadas` para el calendario. No hacer esa transición automáticamente.

### Paso 9. Validación criptográfica y restauración (obligatoria antes de dar las copias por buenas)

En un ordenador, con un ejemplar de la clave privada: §«Prueba trimestral de restauración».
Resultado esperado: GOODMDC en cada archivo, «Copia RECUPERABLE», filas iguales tabla a tabla y las
fotografías esperadas descifradas. Después, limpiar únicamente la base, carpeta y almacén temporal
creados para ese ensayo, según `restauracion-operativa.md`; conservar las custodias independientes.
Hasta superar este paso, **las copias no se consideran verificadas**.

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

| Límite                                                   | Cómo se comprueba                                                       | Estado        |
| -------------------------------------------------------- | ----------------------------------------------------------------------- | ------------- |
| Tamaño máximo de foto (6 MiB)                            | Consulta 16, fila 7                                                     | Paso 0        |
| Memoria y tiempo de `exportar-fotos` en el plan gratuito | Primera copia (duración por foto); documentación de Supabase            | NO VERIFICADO |
| Petición a PostgREST con una foto de 5 MiB (≈10 MiB hex) | Primera copia con la foto más grande                                    | NO VERIFICADO |
| Duración total (límite del trabajo: 60 min)              | Registro de la primera copia                                            | NO VERIFICADO |
| Almacenamiento de artefactos (90 copias)                 | Suma global compartida + 90 copias + margen; comprobar antes de activar | NO VERIFICADO |

### Desactivar

Borrar la variable `GSB_COPIAS` detiene las copias al momento (GSB-204). El flujo pasa a terminar en
rojo, «falta la activación expresa», mientras queden secretos. Borrar también los secretos del
entorno lo deja en verde, «Copias sin activar». Borrar el secreto `GSB_COPIA_FOTOS_CLAVE` de la
función impide además que se lea ninguna foto. Para retirar la credencial: `alter role gsb_copias nologin;`. Para
deshacer la migración: solo mediante reversión corregida y con autorización propia; no ejecutar SQL 15 antiguo.

### Cuotas y límites de los planes gratuitos (GSB-216, 10/12/2026)

**Verificado mediante conector GitHub, dos páginas completas de artefactos:** 142 artefactos
vigentes, **107 871 251 bytes** (107,87 MB decimales; 102,87 MiB). Ninguno se denomina copia de GSB.
La bajada frente a 158 en GSB-212 es una diferencia de inventario; Work no ha borrado artefactos.
Esto mide **este repositorio**, no el uso total de la cuenta, Packages ni el consumo acumulado facturable.

**Documentación oficial consultada el 10/12/2026:**

- GitHub Free incluye **500 MB de artefactos**, compartidos con Packages y otros repositorios
  de la cuenta. Los runners estándar en repositorios públicos son gratuitos; los grandes no.
  Caché: **10 GB por repositorio**, cuota separada. El almacenamiento se acumula por horas;
  borrar archivos no borra el consumo ya acumulado del ciclo. El panel puede retrasarse 6–12 horas.
- GitHub puede desactivar los flujos programados de un repositorio público tras **60 días sin actividad**.
  El calendario puede sufrir retrasos; no equivale a garantía de recuperación diaria.
- Supabase Free: **500 MB de BD por proyecto**, **1 GB Storage**, **5 GB de salida** y **500 000
  invocaciones**. Las cuotas de consumo, salvo tamaño BD, se aplican a la organización.
- Edge Functions: **256 MB de memoria**, **150 s de duración en Free**, **2 s de CPU** por worker
  y **150 s de espera de petición**. Una medición local no demuestra que una foto máxima pase en Supabase.

**Último uso Supabase acreditado (GSB-212, 09/12; no se consulta de nuevo aquí):** BD 0,029/0,5 GB;
salida 0,001/5 GB; Storage 0/1 GB; 57/500 000 invocaciones; MAU 1/50 000. Panel con retraso posible.
No se consultan otros proyectos para estimar la capacidad de este.

**Panel de la cuenta verificado el 11/12/2026 (continuidad GSB-216):** GitHub Free.
Actions muestra 6,71 USD de consumo bruto y 6,71 USD de descuentos, con **0 USD facturables**.
La cuota incluida de cómputo muestra 0/12 USD; almacenamiento Actions, **0 GB/0,5 GB**.
Este último es el valor presentado por el panel: no acredita por sí solo espacio libre exacto en bytes
ni sustituye la proyección de retención. Las alertas de consumo incluido están activas.

El presupuesto de Actions de la cuenta es **0/0 USD**, con estado **Usage blocked**; Packages
muestra también 0/0 USD y uso adicional bloqueado. Se consultó sin modificar límites ni contratar.
El uso público descontado no es una factura de 6,71 USD. La interfaz incluye otros productos,
pero no se han consultado sus repositorios ni se han alterado sus presupuestos.

La identificación y la comprobación global de plan/presupuesto dejan de ser bloqueos pendientes.
Sigue siendo obligatorio dimensionar toda la retención antes de activar copias y vigilar cambios
posteriores; el almacenamiento de artefactos es distinto del almacenamiento de caché.
Fuentes de la comprobación: <https://github.com/settings/billing> y
<https://github.com/settings/billing/budgets>.

Hoja de cálculo previa, con todas las cantidades en bytes:

`presupuesto_copias = cuota_compartida - otros_artefactos_y_Packages - margen_de_CI_y_crecimiento`

`90 * tamaño_copia_máxima_previsto <= presupuesto_copias`

Ejemplo conservador, **no capacidad acreditada**: 500 000 000 bytes menos los 107 871 251 medidos y
100 000 000 de margen dejarían solo 292 128 749 para copias, unos **3,25 MB por copia a 90 días**,
y únicamente si no existiera otro consumo. Fotos: contar también descarga diaria y sobrecarga de
hexadecimal al presupuestar salida; comprobar unidades y consumo real, no asumir que equivale al tamaño original.

Fuentes oficiales:

- <https://docs.github.com/en/billing/concepts/product-billing/github-actions>
- <https://docs.github.com/en/actions/reference/limits>
- <https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows>
- <https://supabase.com/docs/guides/platform/billing-on-supabase>
- <https://supabase.com/docs/guides/functions/limits>

### pg_net (no afecta a las copias)

Work confirmó que **pg_net no está instalado** en producción. Las copias no lo necesitan (las
ejecuta GitHub). Sí lo necesitaría una activación futura de la purga de archivos (`purgar-archivos`
llamada desde pg_cron); eso es otra autorización.

## Recuperación (solo ante una pérdida real y con autorización expresa)

La restauración local y la recuperación del servicio son operaciones distintas. Aplicar
[`restauracion-operativa.md`](restauracion-operativa.md): conservar el artefacto original,
restaurar en PostgreSQL desechable y validar antes de preparar cualquier carga productiva.
No se proporciona una orden genérica para volcar sobre Supabase: hacen falta identidad y estado
del destino, reconciliación de cuentas/UUID, rutas de Storage, coherencia de migraciones y revisión
de los plazos restaurados frente a los cron que aún existan. Un plan específico debe resolver
esos puntos y recibir autorización antes de escribir en producción.

### Cuentas de administración (sin exportar secretos TOTP)

Las cuentas, contraseñas y secretos TOTP de `auth` **no se copian**. Las filas de
`gsb.miembros_equipo` no recuperan por sí solas el acceso. Si se conserva el proyecto, comprobar
las cuentas existentes sin restablecerlas preventivamente; si se autorizara otro destino, preparar
altas y reconciliación de roles con sus nuevos UUID, preservando la auditoría histórica.

La lista privada de equipo debe incluir roles y canales de contacto, junto con un procedimiento
de recuperación personal de MFA y de configuración/secretos. No basta por sí sola para recuperar
el servicio. **No borrar factores MFA ni asignar roles desde SQL como rutina de restauración.**
Cualquier recuperación de cuenta, privilegio o cambio de factor requiere alcance y autorización
específicos, conservando el acceso de la administración que siga operativa. No se crean proyectos
Supabase con esta preparación.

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

## Continuidad GSB-215/216

Preparados el modo de ensayo manual, las barreras de restauración, la corrección de SQL 11/14 y
12/15 y los procedimientos de SMTP/equipo/purgas. Ninguna variable, secreto, clave privada o copia
real se ha creado con esta intervención. No se repiten SQL 10, 13, 17 ni el despliegue de funciones.
Las pruebas locales no sustituyen la primera copia y restauración reales de VXG.
