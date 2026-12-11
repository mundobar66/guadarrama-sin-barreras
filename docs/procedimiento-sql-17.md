# Procedimiento · SQL manual 17 (P-40: serialización de las operaciones de equipo)

**Estado: APLICADA y verificada por Work el 09/12/2026 (GSB-212).** SQL 17 ejecutado una sola vez,
seis filas OK e INTERVENCIÓN COMPLETADA; SQL 18 posterior APLICADA. ACL, roles, MFA y datos intactos.
**No volver a ejecutar SQL 17.** El procedimiento que sigue se conserva como referencia histórica;
no constituye autorización para repetir ni revertir. SMTP y segunda administración siguen pendientes.

## Qué corrige

`api.asignar_rol` y `api.revocar_rol` podían dejar el proyecto **sin ninguna cuenta de administración** si dos
administraciones se revocaban (o se rebajaban a moderador) la una a la otra a la vez (P-40,
`docs/revision-seguridad-equipo.md`).

La migración `20261209100000_serializar_roles.sql` hace tres cosas:

1. **Serializa** las dos funciones con `lock table gsb.miembros_equipo in share row exclusive mode`. Este bloqueo frena
   solo las escrituras en el equipo. Las lecturas y la moderación siguen funcionando.
2. **Vuelve a comprobar** el rol de quien actúa, ya dentro del bloqueo y con los datos confirmados.
3. **Rechaza** cualquier cambio que deje cero administraciones activas.

No cambia firmas, permisos, cuentas, roles, MFA ni datos.

Es **requisito previo para P-31** (segundo administrador): con una sola cuenta el riesgo no existe; con dos, sí.

## Pruebas (VERIFICADO en local, PostgreSQL 16)

- `tests/db/roles-concurrencia.test.ts`:
  - reproduce el fallo con las funciones anteriores: las dos revocaciones simultáneas terminan y no queda
    administración;
  - comprueba que, con la migración, la segunda operación espera, falla y queda una administración, también al
    rebajar a moderador o al mezclar las dos operaciones;
  - comprueba que las lecturas no se bloquean y que los permisos son los de antes.
- `tests/db/sql-manual-17.test.ts` cubre:
  - archivos al día con la migración;
  - estado previo y posterior;
  - aplicación única;
  - reversión;
  - base ajena o sin SQL 13;
  - cuerpo desconocido;
  - fines de línea CRLF;
  - revocación cruzada tras aplicar 17.

## Archivos

| Archivo                                      | Uso                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------- |
| `supabase/manual/18-estado-migracion-17.sql` | Consulta de **solo lectura**. Fila 99: `APLICADA`, `NO APLICADA` o `DESCONOCIDO` |
| `supabase/manual/17-serializar-roles.sql`    | Aplicación **única**, todo o nada, verificada antes del `COMMIT`                 |
| `supabase/manual/19-reversion-17.sql`        | Reversión de emergencia (vuelve el riesgo de P-40)                               |

Se generan con `node scripts/sql-manual/generar-17.mjs`. No se editan a mano.

La huella del proyecto **no depende de incidencias concretas**: exige el esquema `gsb`, la base `postgres` y el estado
posterior a SQL 13. Así sigue siendo válida después de la limpieza de GSB-196.

## Pasos (con autorización)

1. Ejecutar **18**. La fila 99 debe decir `NO APLICADA` y las filas 1, 4 y 5, `OK`. Si no, parar y copiar la tabla.
2. Ejecutar **17**, el archivo completo y una sola vez:
   - filas 1–5 en `OK` y la 100 «INTERVENCIÓN COMPLETADA» → aplicada;
   - error «ABORTADO…» → no se ha aplicado nada; copiar el mensaje y no reintentar;
   - cualquier otro resultado → ejecutar 18 antes de hacer nada más.
3. Ejecutar **18** otra vez: la fila 99 debe decir `APLICADA`.
4. Comprobar desde la web que el panel sigue funcionando con la cuenta de administración. No hace falta tocar roles.

Durante unos segundos, 17 bloquea las escrituras en el equipo. La recepción y la moderación no se interrumpen.

## Aviso sobre los SQL 11 y 14 (GSB-199)

Las consultas de estado **11** y **14** identifican el proyecto por la existencia de `GSB-2026-000001`, con su fecha
de creación, y de `GSB-2026-000002`. Si la limpieza de GSB-196 eliminó esas incidencias, 11 y 14 dirán que la base no
coincide con el proyecto, aunque 10 y 13 sigan aplicadas. **NO VERIFICADO** desde esta sesión. La segunda sesión debe
comprobarlo antes de volver a usarlas. 17/18/19 no tienen ese problema.
