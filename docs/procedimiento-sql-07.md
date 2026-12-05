# Procedimiento del SQL 07 en producción: aplicación, verificación y recuperación (GSB-078)

Proyecto: `gfijpxokvfbekuqxyjgm`. Migración: `20261205100000_retirada_y_fotos_pendientes.sql`
(P-34 y retirada de publicaciones, ADR-0020). **Ejecutar solo con autorización expresa.**

| Archivo                                      | Qué hace                                                                | Escribe |
| -------------------------------------------- | ----------------------------------------------------------------------- | :-----: |
| `supabase/manual/08-estado-migracion-07.sql` | Consulta de estado: APLICADA, NO APLICADA, INESPERADO o BASE INCORRECTA |   No    |
| `supabase/manual/07-p34-y-retirada.sql`      | Aplica la migración, todo o nada, verificada antes del COMMIT           |   Sí    |
| `supabase/manual/09-reversion-07.sql`        | Reversión de emergencia del código (no de los datos)                    |   Sí    |

Los tres los genera `scripts/sql-manual/generar-07.mjs` a partir de las migraciones. No se
editan a mano: una prueba unitaria lo comprueba.

## 1. Qué comprueba la consulta 08 (y 07 y 09 antes del COMMIT)

1. **Identidad** del proyecto: la base se llama `postgres` y existe la huella de `GSB-2026-000001`
   y `000002`.
2. **Disparador** `incidencias_cerrar_fotos` con la definición exacta.
3. **Cuerpo** de las 4 funciones, idéntico al de la migración (MD5 de `pg_proc.prosrc`). En el
   estado previo, `gsb.validar_cambio_incidencia` debe ser idéntica a la original. **Versión 3
   (GSB-089):** antes del MD5 se convierten los finales de línea CRLF en LF, y nada más. En
   producción la función original está guardada con CRLF (GSB-088: 2.920 frente a 2.851 bytes,
   69 saltos de línea, sin otra diferencia), y la v2 lo daba por error como `INESPERADO`. Un CR
   suelto, un espacio, una línea añadida o cualquier cambio de lógica siguen dando `FALLO`.
   La lista de políticas esperadas tampoco depende ya de los finales de línea del archivo, por si
   07 se pega con CRLF.
4. Funciones con `SECURITY DEFINER`, `search_path` vacío y el mismo propietario que las tablas.
5. **Permisos efectivos de todos los roles no superusuarios**, no solo `anon`, `authenticated` y
   `PUBLIC`:
   - para cada rol se usa `has_function_privilege`, que incluye la herencia;
   - solo pueden ejecutar el propietario y los miembros de los roles autorizados
     (`authenticated` para `api.retirar_publicacion` y `gsb.foto_publica_retirable`; nadie para
     las funciones de disparador);
   - además se revisa la ACL explícita: ni PUBLIC ni otros roles.
6. **Políticas de Storage**: el conjunto completo de políticas de `storage.objects` y
   `storage.buckets`, con su orden, roles y **predicados** (`USING` y `WITH CHECK`, normalizados).
   Tiene que ser exactamente el esperado:
   - antes: solo `gsb_cuarentena_lectura_equipo`;
   - después: esa política más `gsb_publicas_retirables_lectura` y
     `gsb_publicas_retirables_borrado`.
     Una política adicional o un predicado distinto da **FALLO**.
7. **Buckets**: `fotos-publicas` público y `fotos-cuarentena` privado.
8. Sigue prohibida la transición directa de publicada a rechazada.
9. **P-34**: no hay fotos pendientes ni aprobadas en incidencias rechazadas o duplicadas
   (obligatorio solo en APLICADA).
10. Marcas `aplicar_sql_07` y `revertir_sql_07` en la auditoría.
11. Informativas: incidencias por estado y objetos de `fotos-publicas`, en total y de fotos
    rechazadas pendientes de borrar (P-36).

07 añade, antes del COMMIT:

- que no cambian las incidencias, el equipo, los factores MFA ni las fotos ajenas a la
  regularización;
- que la auditoría anterior queda intacta y solo se añaden las filas de regularización y una
  marca.

Bloquea la escritura en `gsb.incidencias`, `gsb.fotos`, `gsb.miembros_equipo` y `gsb.auditoria`
durante unos segundos (`lock_timeout` de 15 s): un envío simultáneo espera, no se pierde.

## 2. Ejecución (persona: Work, en el SQL Editor)

1. Ejecutar **08**. Debe decir `NO APLICADA`. Con cualquier otro resultado, **detenerse** y
   copiar la tabla.
2. Ejecutar **07** completo y leer el resultado:
   - **Tabla con todo «OK»** y última fila «INTERVENCIÓN COMPLETADA»: aplicado.
   - **ERROR que empieza por «ABORTADO»**: la propia transacción ha hecho ROLLBACK y no se ha
     aplicado nada. Copiar el mensaje y no reintentar.
   - **Cualquier otra cosa** (otro error, tiempo agotado, corte, pantalla en blanco): resultado
     **INCIERTO**. Pasar a la recuperación (§3).
3. Ejecutar **08** otra vez. Debe decir `APLICADA`.

## 3. Recuperación tras el COMMIT (respuesta perdida o dudosa)

PostgreSQL aplica todo o nada. Si el COMMIT llegó a ejecutarse, la migración está completa y
verificada. Si no llegó, no hay ningún cambio. Lo único que puede perderse es **la respuesta**.
Por eso:

1. **No** volver a ejecutar 07 a ciegas. Ejecutar **08**, que es de solo lectura.
2. Según el resultado:
   - `APLICADA`: terminado. La marca `aplicar_sql_07` de la auditoría prueba que el COMMIT se
     ejecutó tras pasar todas las verificaciones.
   - `NO APLICADA`: no se aplicó nada. Se puede ejecutar 07 de nuevo.
   - `INESPERADO` o `BASE INCORRECTA`: detenerse y copiar la tabla para su análisis. No ejecutar
     07 ni 09.
3. Ejecutar 07 dos veces es seguro: la segunda vez no regulariza nada más y solo añade otra
   marca. También lo es en la misma sesión del Editor, porque se limpian las tablas temporales
   de la ejecución anterior.

### Reversión (solo si se decide deshacer la migración)

Con autorización expresa y solo desde `APLICADA`, ejecutar **09**:

- borra los objetos de la migración (2 políticas, el disparador y 3 funciones);
- restaura la función original de validación;
- añade la marca `revertir_sql_07`.

**No toca datos:**

- las fotos regularizadas siguen rechazadas, porque devolverlas a «pendiente» reabriría P-34;
- no se borra ni se modifica ninguna fila de la auditoría ni del historial, que son de solo
  inserción.

Después, 08 dice `NO APLICADA (revertida)` y 07 se puede volver a aplicar. Nada de esto altera
el historial de auditoría: solo añade filas.

## 4. Pruebas realizadas (GSB-078)

- `tests/db/sql-manual-07.test.ts` (PostgreSQL 15/16/17 local y CI), 22 escenarios (6 de ellos
  de finales de línea, GSB-089: función de producción con CRLF, 07/08/09 enviados con CRLF, CRLF con
  un cambio funcional real, CR suelto, espacio y línea añadidos, y función nueva alterada con CRLF):
  - ejecución correcta;
  - reejecución;
  - misma sesión del Editor;
  - huella incorrecta;
  - archivos sin adaptar fuera de la base `postgres`;
  - fallo de verificación antes del COMMIT (privilegios por defecto inesperados), con ROLLBACK
    total;
  - conexión cortada antes del COMMIT;
  - respuesta perdida después del COMMIT;
  - permisos inesperados directos, heredados y PUBLIC;
  - política previa con predicado incorrecto;
  - política adicional;
  - predicado alterado;
  - función alterada;
  - reversión y reaplicación;
  - 08 en una transacción `READ ONLY`.
- `scripts/storage-local/ejecutar.sh` (Docker, sin conexión a Supabase), con estos servidores
  reales:
  - **PostgreSQL de Supabase** (`supabase/postgres:17.12.0.006`), con sus roles reales;
  - **esquema `auth` real**, creado por las migraciones de `supabase/gotrue:v2.186.0`;
  - **Supabase Storage** (`supabase/storage-api:v1.33.0`).
    Aplica 07, 08 y 09 **sin modificar** y comprueba por HTTP, con el mismo cliente `storage-js`
    del panel, quién puede borrar en `fotos-publicas` (P-36). Resultado: 16/16.

## 5. Prueba controlada de P-36 en producción (tras aplicar 07; autorizada por GSB-083)

`GSB-2026-000003` (P-33) ya está **rechazada**: lo verifiqué desde fuera el 05/12/2026 a las
14:03 UTC, con el cambio registrado a las 13:55:42 UTC. Ya no sirve para esta prueba, porque su
foto no se puede aprobar. Hace falta **un envío de prueba nuevo**, autorizado por GSB-083
solo después de que 08 diga `APLICADA`:

1. Claude: enviar desde la web publicada una incidencia «PRUEBA P-36 - NO PUBLICAR» con una
   fotografía de un rectángulo de color liso, sin datos personales. El código privado queda solo
   en el entorno temporal.
2. Work, en el panel: en esa foto, escribir el texto alternativo «PRUEBA P-36: rectángulo de
   color, no es una barrera» y pulsar **Aprobar**. `aprobar-foto` la copia a `fotos-publicas`, en
   una ruta no enumerable. **No publicar.**
3. Work: ejecutar 08. La fila 13 debe decir `1 / 0`. Copiar la ruta del archivo que aparece en
   esa fila (no contiene datos personales) para el paso 6.
4. Work, en el panel: escribir el comentario «PRUEBA P-36. No es una barrera real.» y pulsar **Rechazar**.
   El aviso debe decir «Incidencia GSB-… rechazada.» **sin** «Atención: no se han podido
   retirar…».
5. Work: ejecutar 08. Debe dar fila 13 `0 / 0`, fila 10 `OK` y fila 99 `APLICADA`.
6. Claude: comprobar desde fuera el seguimiento («rechazada»), que no hay nada publicado y que la
   URL pública de esa ruta ya no devuelve la imagen (HTTP 400 o 404).

Si en el paso 4 aparece «Atención…», hay que borrar el archivo a mano en Storage →
`fotos-publicas`; la ruta está en la auditoría y en la fila 13 de 08. Después se informa.
