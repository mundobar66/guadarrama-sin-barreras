# Procedimiento del SQL 13 en producción: cifrado en origen de las copias (GSB-148)

Proyecto: `gfijpxokvfbekuqxyjgm`. Migración: `20261208100000_copias_cifrado_en_origen.sql` (P-41,
propuesta D, ADR-0022). **Ejecutar solo con autorización expresa** y **después** del SQL 10
([procedimiento-sql-10.md](procedimiento-sql-10.md)).

> **Continuidad GSB-215/216.** SQL 10 y 13 ya están aplicados: no repetirlos. La versión antigua
> dependía de incidencias de prueba eliminadas por GSB-196. La versión revisada en esta rama
> verifica compatibilidad estructural (tablas/columnas y funciones base exactas, seguridad y permisos)
> y coherencia de marcas MD5; no requiere recrear datos. **Antes de cualquier consulta o intervención,
> identificar externamente `gfijpxokvfbekuqxyjgm` en el panel Supabase o en la conexión verificada.**
> SQL por sí solo no distingue un clon idéntico. Las reversiones 12/15 no están autorizadas.
> Las huellas de las secciones históricas corresponden a versiones anteriores: comprobar las actuales
> sobre el commit revisado y sus archivos Raw; no mezclar versiones.

| Archivo                                            | Qué hace                                                                                        | Escribe |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------- | :-----: |
| `supabase/manual/14-estado-migracion-13.sql`       | Estado: REQUIERE SQL 10, NO APLICADA, APLICADA, INESPERADO o BASE INCORRECTA                    |   No    |
| `supabase/manual/13-cifrado-en-origen.sql`         | Aplica la migración **una sola vez**, todo o nada, verificada antes del COMMIT                  |   Sí    |
| `supabase/manual/15-reversion-13.sql`              | Reversión de emergencia: vuelve **exactamente** al estado de SQL 10, con `gsb_copias` sin login |   Sí    |
| `supabase/manual/16-consistencia-fotos-copias.sql` | Coherencia entre `gsb.fotos` y Storage (solo recuentos y tamaños)                               |   No    |

13, 14 y 15 los genera `scripts/sql-manual/generar-13.mjs`, con las **mismas piezas** que el SQL 10
(`generar-10.mjs`). **No se editan a mano**: una prueba unitaria lo comprueba. 16 es una consulta
fija.

**No establece la clave pública, no activa `gsb_copias`, no despliega funciones, no crea secretos
y no programa nada en pg_cron.**

## 1. Garantías (las mismas que SQL 10)

| Garantía                                       | Cómo                                                                                                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identidad externa y compatibilidad estructural | Identidad externa obligatoria; SQL verifica base `postgres` y huella estructural estable de tablas/funciones/permisos, sin depender de datos de prueba |
| Comprobaciones previas                         | Estado `NO APLICADA` (con SQL 10 `APLICADA`), `gsb_copias` **sin inicio de sesión** y sin sesiones, y funciones de pgcrypto en `extensions`            |
| Ejecución transaccional                        | Un solo `begin … commit`, bloqueo de escritura de 15 s como máximo, migración copiada **literalmente**                                                 |
| Comprobaciones críticas antes del COMMIT       | 23 comprobaciones; si falla una, «ABORTADO (ROLLBACK completo)» y no queda nada                                                                        |
| Registro de aplicación única                   | Marca `aplicar_sql_13` con la huella MD5 de la migración; una segunda ejecución aborta                                                                 |
| Verificación independiente de solo lectura     | Consulta 14: una sola `SELECT`, válida en una transacción `READ ONLY`, que incluye la consulta 11 completa                                             |
| Recuperación                                   | §3 (respuesta perdida) y 15 (reversión)                                                                                                                |
| Huellas y recuentos                            | §5                                                                                                                                                     |

## 2. Qué comprueba la consulta 14 (y 13 y 15 antes del COMMIT)

1. **Compatibilidad estructural** y requisito de identidad externa del proyecto (ver aviso inicial).
2. **Requisito:** estado de SQL 10 según la consulta 11, incluida completa. Antes de 13 debe decir
   `APLICADA`; después, `APLICADA + CIFRADO EN ORIGEN (20261208100000)`.
3. **Cuerpo de las 8 funciones** (MD5 de `pg_proc.prosrc`, con CRLF → LF como única normalización):
   - las 6 nuevas: `establecer_clave_copias`, `copias_clave_id`, `exportar_copia_cifrada`,
     `exportar_copia_fotos_esperadas`, `api.servidor_foto_para_copia` y
     `api.servidor_cifrar_para_copia`;
   - `activar_credencial_copias`, con el cuerpo nuevo, que **se niega a activar** sin clave
     pública o si `gsb_copias` puede leer alguna tabla;
   - `copias_tablas_sin_politica`, que debe **desaparecer**.
4. `SECURITY DEFINER` o `INVOKER`, `search_path` vacío y el mismo propietario que las tablas.
5. **Permisos efectivos de todos los roles** (herencia y PUBLIC incluidos):
   - `gsb_copias`: solo las 3 funciones de exportación;
   - `service_role`: solo las 2 funciones `servidor_*`;
   - nadie más ejecuta `establecer_clave_copias` ni `activar_credencial_copias`.
6. **Tabla `gsb.copias_clave_publica`:** RLS activado, ninguna política y ningún privilegio de otros
   roles. Los roles predefinidos `pg_read_all_data` y `pg_write_all_data` (y sus miembros de la
   plataforma) se excluyen porque acceden a todas las tablas por diseño; **nunca** se excluyen
   `anon`, `authenticated`, `service_role`, `authenticator` ni `gsb_copias`.
7. **Vista `gsb.copias_fotos_esperadas`:** `security_barrier` y sin privilegios de otros roles.
8. **Rol `gsb_copias`:** no lee **ninguna** tabla, vista ni secuencia de `gsb`, no aparece en
   ninguna política, no tiene privilegios por defecto y solo ejecuta las 3 funciones.
9. **Informativas:** inicio de sesión de `gsb_copias`, clave pública (identificador y fecha, o «sin
   establecer»), pg_net y Vault, marcas `aplicar_sql_13` y `revertir_sql_13` y huella registrada.

13 añade, antes del COMMIT:

- **Posteriores:** consulta 11 en `APLICADA + CIFRADO EN ORIGEN`, `gsb_copias` sin inicio de sesión,
  clave **sin establecer**, auditoría anterior intacta con una sola marca nueva;
- **sin cambios** en incidencias, fotos, contactos, historial, equipo, factores MFA, demás roles y
  pertenencias, demás funciones de `gsb` y `api` (cuerpo y permisos), políticas ajenas,
  configuración y **pg_cron** (la tarea `gsb-purga-diaria` sigue igual).

### Impedir el sistema anterior

- 13 **aborta** si `gsb_copias` tiene inicio de sesión: sería la credencial del sistema anterior,
  con lectura en claro. Primero se desactiva (`alter role gsb_copias nologin;`, con autorización).
- Tras 13, `activar_credencial_copias` **no** da inicio de sesión sin clave pública ni si el rol
  puede leer alguna tabla. El script de copia también se niega a trabajar con una credencial que
  pueda leer tablas, y el flujo de GitHub falla si existen los secretos antiguos
  (`GSB_COPIA_FRASE`, `GSB_COPIA_S3_ID`, `GSB_COPIA_S3_CLAVE`).
- 10 y 12 abortan en el estado posterior a 13 (ver procedimiento-sql-10.md).

## 3. Ejecución (Work, en el SQL Editor; Chrome en Android con «Versión para ordenador»)

Cada archivo se abre en GitHub, en la rama `main` → **Raw**. Mantén pulsado el texto →
**Seleccionar todo** → **Copiar**. En Supabase → **SQL Editor → New query**, pégalo **completo** y
pulsa **Run**. Antes, compara el número de líneas y, si puedes, el SHA-256 (§5).

1. Ejecutar **11**: debe decir `APLICADA` (SQL 10 ya aplicada). Si dice `NO APLICADA`, primero
   SQL 10.
2. Ejecutar **14**: debe decir `NO APLICADA`, con la fila 10 en «sin activar (nologin)». Con
   cualquier otro resultado, **detenerse** y copiar la tabla.
3. Ejecutar **13** completo:
   - **todo «OK»** y última fila «INTERVENCIÓN COMPLETADA»: aplicado;
   - **ERROR «ABORTADO…»**: no se ha aplicado nada; copiar el mensaje y no reintentar;
   - **cualquier otra cosa**: resultado **INCIERTO** → §4.
4. Ejecutar **14**: `APLICADA`, fila 2 `APLICADA + CIFRADO EN ORIGEN (20261208100000)`, fila 11
   «sin establecer».
5. Ejecutar **11**: `APLICADA + CIFRADO EN ORIGEN (20261208100000)`.
6. Comunicar **solo** las tablas de resultados: no contienen datos personales.

## 4. Recuperación

**Respuesta perdida o dudosa:** no repetir 13 a ciegas. Ejecutar **14**:

- `APLICADA`: terminado (la marca con la huella prueba que el COMMIT pasó todas las verificaciones);
- `NO APLICADA`: no se aplicó nada; se puede ejecutar 13 de nuevo;
- `INESPERADO` o `BASE INCORRECTA`: detenerse y copiar la tabla.

**Reversión (15), solo con autorización expresa y desde `APLICADA`:**

1. **Primero**, `gsb_copias` pasa a `NOLOGIN` y pierde la contraseña: el estado de SQL 10 le
   devuelve la lectura en claro, así que nunca queda activo.
2. Borra las 6 funciones, la vista y la tabla de la clave pública (es **pública**; su identificador
   queda en la auditoría).
3. Restaura `activar_credencial_copias`, `copias_tablas_sin_politica`, los privilegios y las
   políticas `copias_lectura`, copiados literalmente de la migración `20261207100000`.
4. Comprueba antes del COMMIT: 14 en `NO APLICADA (revertida)`, 11 en `APLICADA`, `gsb_copias` sin
   login, auditoría intacta, y nada más cambiado.
5. **Después**, borrar los secretos `GSB_COPIA_DB_URL` y `GSB_COPIA_FOTOS_CLAVE` (GitHub) y
   `GSB_COPIA_FOTOS_CLAVE` (Supabase): la copia diaria queda inactiva.

Aborta si `gsb_copias` tiene una sesión abierta (una copia en curso). No toca datos ni borra filas
de la auditoría. Después, 13 se puede volver a aplicar.

## 5. Huellas (GSB-148)

| Archivo                            | Líneas | SHA-256                                                            |
| ---------------------------------- | -----: | ------------------------------------------------------------------ |
| `13-cifrado-en-origen.sql`         |   1271 | `a69fedf9e11817a167a8af648f2ed938228e76a4e981421a5d2ceca86d8a2715` |
| `14-estado-migracion-13.sql`       |    406 | `2280385af20a37b116c029fbd8c4104b521bdbf62d3d5b2ce47ef7e09bd42840` |
| `15-reversion-13.sql`              |   1039 | `9078007b996e8eb97cddb0fa60099122e57bf32a1c1eced3125ad5c07c20d7ab` |
| `16-consistencia-fotos-copias.sql` |     67 | `65c998f85b985da7703a6a050539799c13ba1c9ac428a098a4c6e2e02ec4648c` |

MD5 de la migración `20261208100000` (CRLF → LF): `ed6b7eaf7f5acc9e4809117a445eea4a`. La fila 14
de la consulta 14 debe mostrarla tras aplicar 13. Se toman siempre de la rama `main` una vez
fusionada la PR; si no coinciden, no ejecutar.

**Resultados esperados:**

| Momento     | 11                                              | 14 (fila 99)              | 13 / 15                                    |
| ----------- | ----------------------------------------------- | ------------------------- | ------------------------------------------ |
| Antes de 13 | `APLICADA`                                      | `NO APLICADA`             | 13: 24 filas, todas «OK»                   |
| Tras 13     | `APLICADA + CIFRADO EN ORIGEN (20261208100000)` | `APLICADA` (marcas 1 / 0) | 13 de nuevo: «ABORTADO … ya está APLICADA» |
| Tras 15     | `APLICADA`                                      | `NO APLICADA (revertida)` | 15: 23 filas, todas «OK»                   |

## 6. Pruebas realizadas (VERIFICADO en local; también en el CI)

`tests/db/sql-manual-13.test.ts`. La plantilla reproduce producción (todas las migraciones salvo
`20261205120000` y desde `20261207100000`, datos ficticios «PRUEBA») y cada copia aplica SQL 10 con
el propio archivo 10. 13 escenarios:

- ejecución correcta (24 filas «OK»; `gsb_copias` no lee ninguna relación de `gsb`);
- 14 en una transacción `READ ONLY`;
- **aplicación única**, y 10 y 12 abortan después de 13;
- **sin SQL 10**: `REQUIERE SQL 10` y aborta;
- **`gsb_copias` activado con el sistema anterior**: aborta;
- otra base o huella incorrecta;
- **privilegios indebidos** inyectados (lectura de la clave para `anon`, `EXECUTE` de cifrado para
  `authenticated`, lectura en claro para `gsb_copias`): ROLLBACK;
- cambio de la configuración durante la intervención: ROLLBACK;
- **finales de línea**: 13, 14 y 15 con CRLF;
- **reversión con clave establecida y credencial activada**: estado de SQL 10 exacto, `gsb_copias`
  sin login, y reaplicación;
- 15 solo desde `APLICADA` y **no con una sesión de copia abierta**;
- 16: faltas, sobrantes públicos y caso coherente, en `READ ONLY`.

En todos los abortos se comprueba que **no cambia nada**.

**NO VERIFICADO en producción:** los privilegios reales de los roles de la plataforma Supabase sobre
tablas nuevas (si alguno diera acceso a la clave o a la vista, 13 **abortaría con ROLLBACK** y diría
cuál), y `pgcrypto` en el PostgreSQL 17.12 de producción (en el CI se prueba con la 15 y la 17).

## 7. Aplicación en producción (GSB-164)

Ejecutado el 06/12/2026 por la segunda sesión de Claude (conector oficial de Supabase, MCP) tras
SQL 10, con los archivos de `23ecb69`: **23/23 comprobaciones «OK»**, datos existentes intactos,
clave pública sin establecer y `gsb_copias` sin inicio de sesión, según su informe GSB-164. Las
copias siguen **sin activar**. **No repetir 13.**

## Archivos revisados GSB-215/216 (10/12/2026)

Revisión local para PR; no ejecutada en producción. Las migraciones originales no cambian.

| Archivo                      | Líneas |  Bytes | SHA-256                                                            |
| ---------------------------- | -----: | -----: | ------------------------------------------------------------------ |
| `13-cifrado-en-origen.sql`   |   1499 | 123522 | `1b5009d9c4ac9a831f829a605b4c15751c81c31b054571ab022b953636dc7ed9` |
| `14-estado-migracion-13.sql` |    501 |  45739 | `71f263404eb7fab2cf79bfbdeca758126c048fe55133eb2106f1b06a26e3a778` |
| `15-reversion-13.sql`        |   1267 | 111076 | `dff4ed356f4f218210b2b057bdd3516b3d73247af363f6466841d49a8c1f8f23` |
