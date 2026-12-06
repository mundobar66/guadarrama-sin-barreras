# Conservación de datos y purgas (P-44, P-45 · GSB-124)

**Nada de esto está activo en producción.** Cada borrado depende de un plazo con
`aprobado_por_vxg = true`, y la migración `20261207100000_conservacion_y_copias.sql` crea los
plazos nuevos **sin aprobar**. Activar cualquier purga exige la decisión de VXG y la autorización
expresa de la dirección.

## 1. Qué se borra y cómo

| Dato                                           | Plazo propuesto (clave)                                                 | Mecanismo                                                                                                                                                                              |
| ---------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contactos                                      | 365 días tras el cierre (`conservacion_contactos_dias`)                 | `gsb.purgar_datos_caducados()` (sin cambios)                                                                                                                                           |
| **Fotos rechazadas (P-44)**                    | 30 días tras el rechazo (`conservacion_fotos_rechazadas_dias`)          | Función **`purgar-archivos`**: borra el **archivo** de `fotos-cuarentena` (y la copia de `fotos-publicas` si quedara) y **después** la fila, con `api.servidor_confirmar_borrado_foto` |
| **Incidencias rechazadas o duplicadas (P-45)** | 365 días tras el cierre (`conservacion_incidencias_no_publicadas_dias`) | `gsb.purgar_datos_caducados()`: borra la incidencia con su **historial**, sus categorías y su contacto; deja constancia en la auditoría                                                |
| **Auditoría (P-45)**                           | 3 años (`conservacion_auditoria_dias`)                                  | `gsb.purgar_datos_caducados()`                                                                                                                                                         |
| Huella de envíos                               | 1 día                                                                   | `gsb.purgar_datos_caducados()` (no depende de aprobación: registro técnico)                                                                                                            |
| Intentos fallidos de seguimiento               | 7 días                                                                  | Ídem                                                                                                                                                                                   |

Garantías (probadas en `tests/db/conservacion-copias.test.ts` y `tests/unit/funciones-servidor.test.ts`):

- **P-44, archivo antes que fila.** La purga SQL ya no borra la fila de una foto rechazada, porque
  dejaba el archivo huérfano en la cuarentena: solo la cuenta. Si Storage falla, la fila se
  conserva y se reintenta al día siguiente. Las fotos usadas en una comprobación no se borran.
- **P-45, solo lo no publicado y ya sin fotos.** Una incidencia rechazada o duplicada se borra solo
  si:
  - ya no le quedan fotos (sus archivos se borran antes);
  - no tiene actuaciones ni comprobaciones;
  - ninguna otra incidencia la señala como original.

  **Nunca se borran incidencias publicadas.** La cadena de resúmenes del historial es por
  incidencia, así que borrar una no altera la integridad de las demás (comprobado).

- **Solo inserción.** El historial y la auditoría solo admiten **borrado de filas** dentro de la
  purga (una marca local de su transacción). Ni siquiera con esa marca se puede modificar una fila,
  vaciar una tabla ni tocar actuaciones o comprobaciones.
- **Solo el servidor.** Ni el público ni el equipo pueden listar ni confirmar borrados.

## 2. Verificación de las purgas programadas (Work, solo lectura)

La migración `20261203130000` programa la purga diaria con `pg_cron` donde está disponible. **NO
VERIFICADO** que esté aplicada y activa en producción. En el **SQL Editor** de Supabase (solo
consultas, no cambia nada):

```sql
-- ¿Existe la tarea programada y está activa?
select jobname, schedule, active from cron.job where jobname like 'gsb-%';
-- Últimas ejecuciones (estado y hora; sin datos personales)
select j.jobname, d.status, d.start_time
from cron.job_run_details d join cron.job j using (jobid)
where j.jobname like 'gsb-%' order by d.start_time desc limit 5;
-- Plazos y si VXG los ha aprobado
select clave, valor, aprobado_por_vxg from gsb.configuracion
where clave like 'conservacion_%' order by clave;
```

Para interpretar el resultado:

- **Si `gsb-purga-diaria` existe y está activa,** la huella de envíos (1 día) y los intentos de
  seguimiento (7 días) **ya se borran**. Entonces la página de Privacidad, que dice que ese
  borrado «tampoco está activo todavía», debe corregirse.
- **Si la tarea no existe,** no se borra nada automáticamente.
- **Mientras `aprobado_por_vxg` sea `false`,** no se borran contactos, fotos, incidencias ni
  auditoría.

## 3. Activación (solo con la decisión de VXG y autorización expresa)

**Requisitos:** la migración `20261207100000` aplicada en producción (con SQL 10:
`docs/procedimiento-sql-10.md`; **hecho en GSB-164**) y la decisión de VXG sobre los
plazos (`docs/registro-actividades-tratamiento.md` §3).

1. **Aprobar los plazos.** Solo los que VXG haya aprobado, con su valor. Lo hace la administración
   en el editor SQL:
   ```sql
   update gsb.configuracion set aprobado_por_vxg = true, actualizado_en = now()
   where clave in ('conservacion_contactos_dias', 'conservacion_fotos_rechazadas_dias',
                   'conservacion_incidencias_no_publicadas_dias', 'conservacion_auditoria_dias');
   insert into gsb.auditoria (accion, entidad, detalles)
   values ('aprobar_plazos', 'configuracion', '{"decision": "VXG <fecha y referencia>"}');
   ```
2. **Función `purgar-archivos`** (para las fotos):
   - Despliegue: **Edge Functions → Deploy a new function**, con el nombre `purgar-archivos` y el
     contenido de `supabase/functions/purgar-archivos/index.ts`. Hay que **desactivar «Verify
     JWT»**: la protege su propia clave.
   - Clave, generada por la base de datos y guardada en Vault (no se escribe en el editor):
     ```sql
     select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'gsb_purga_clave');
     select decrypted_secret from vault.decrypted_secrets where name = 'gsb_purga_clave';
     ```
     El valor que se muestra se guarda como secreto de la función: **Edge Functions → Secrets** →
     `GSB_PURGA_CLAVE`.
   - Tarea diaria, después de la purga SQL:
     ```sql
     select cron.schedule('gsb-purga-archivos', '47 3 * * *', $$
       select net.http_post(
         url := 'https://gfijpxokvfbekuqxyjgm.supabase.co/functions/v1/purgar-archivos',
         headers := jsonb_build_object('Content-Type', 'application/json', 'x-gsb-purga',
           (select decrypted_secret from vault.decrypted_secrets where name = 'gsb_purga_clave')),
         body := '{}'::jsonb)
     $$);
     ```
   - **NO VERIFICADO** en producción: la disponibilidad de `pg_net` y de Vault en el proyecto, y la
     llamada programada.
3. **Comprobación:** las consultas del §2 al día siguiente. La respuesta de la función (en
   `net._http_response`) solo contiene recuentos.

**Para desactivar:**

- `select cron.unschedule('gsb-purga-archivos');`;
- o borrar el secreto `GSB_PURGA_CLAVE` (la función responde 503);
- o volver a poner `aprobado_por_vxg = false`.

## 4. Riesgos conocidos

- Si una incidencia se **reabre** justo entre que la función lista una foto y la borra, la foto
  puede quedar «pendiente» sin archivo. La ventana es de segundos, una vez al día. La reapertura
  ya comprueba que el archivo exista en ese momento. Una foto así no se podría aprobar y habría que
  rechazarla a mano.
- Las copias de seguridad conservan lo borrado hasta **90 días** (retención del artefacto). Esto
  debe constar en el Registro de Actividades (ya consta).
