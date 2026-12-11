# Conservación de datos y purgas (P-44, P-45 · actualización GSB-215)

Proyecto exclusivo `gfijpxokvfbekuqxyjgm`, organización `dkuvjwjwdwiwfxvxmbgt` (VXG).
**Preparación documental del 10/12/2026, sin activar ni modificar producción.**

La tarea técnica preexistente `gsb-purga-diaria` **sí está activa** a las **03:17 UTC** (`17 3 * * *`),
con sus cinco últimas ejecuciones correctas del 05 al 09/12/2026 (GSB-212). Borra huellas de envío
tras un día e intentos de seguimiento tras siete. No se debe desprogramar ni recrear esta tarea.
**No están activadas** las nuevas purgas de contactos, fotos, incidencias no publicadas y auditoría:
los cuatro plazos siguen con `aprobado_por_vxg=false` en la base de datos. La decisión interna
VXG-GSB-001 aprobó los plazos, pero no sustituye la autorización de activación en producción.

GSB-212 verificó cero incidencias, fotos y contactos. Es evidencia fechada, no garantiza que siga
vacío al activar, porque la recepción permanece abierta. No se crean datos ficticios para probar.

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

## 2. Estado conocido y comprobaciones de solo lectura

| Elemento                      | Evidencia GSB-212, 09/12/2026                                                                              | Consecuencia                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Migraciones de SQL 10 y 13    | Aplicadas                                                                                                  | No repetir SQL 10/13 ni usar SQL 12/15                                       |
| `gsb-purga-diaria`            | Activa, `17 3 * * *`, últimas cinco correctas                                                              | Limpieza técnica existente; conservarla                                      |
| `pg_cron`, Vault y `pgcrypto` | Instalados                                                                                                 | No reinstalar                                                                |
| `pg_net`                      | No instalado                                                                                               | Bloquea el diseño actual de llamada HTTP programada; no instalar con GSB-215 |
| `purgar-archivos`             | Pendiente de despliegue                                                                                    | No desplegar ni crear secreto con GSB-215                                    |
| Copias cifradas               | Sin activar, sin primera restauración acreditada                                                           | Falta una recuperación comprobada antes de borrados nuevos                   |
| Plazos                        | Contactos 365, fotos rechazadas 30, incidencias no publicadas 365, auditoría 1095; todos sin aprobar en BD | No ampliar borrados                                                          |

Estas consultas son de solo lectura y solo muestran metadatos. No leer el cuerpo de las tareas
programadas ni resultados que puedan incluir cabeceras, claves o rutas privadas:

```sql
select jobname, schedule, active
from cron.job where jobname like 'gsb-%' order by jobname;

select j.jobname, d.status, d.start_time, d.end_time
from cron.job_run_details d join cron.job j using (jobid)
where j.jobname like 'gsb-%' order by d.start_time desc limit 5;

select clave, valor, aprobado_por_vxg from gsb.configuracion
where clave like 'conservacion_%' order by clave;

select extname, extversion from pg_extension
where extname in ('pg_cron', 'pg_net', 'supabase_vault', 'pgcrypto') order by extname;
```

No se necesitan nuevas lecturas periódicas de evidencia ya verificada; sí actualizar el estado
inmediatamente antes de una intervención autorizada. SQL 11/14 antiguos no son comprobaciones
válidas hasta resolver su identidad basada en incidencias de prueba eliminadas. Los nuevos
archivos deben revisarse conforme al procedimiento específico; aquí no se autoriza ejecutarlos.

## 3. Requisitos antes de presentar la activación

La aprobación de un plazo en BD es por sí misma **una activación**: el cron existente lee la
configuración en cada ejecución y puede empezar a borrar contactos, incidencias o auditoría a las
03:17 UTC siguientes. No hace falta desplegar una función nueva para esos borrados. Por eso se
retira el antiguo ejemplo genérico que marcaba todos los plazos como aprobados.

Antes de pedir autorización final deben existir estos resultados concretos:

1. Identidad del proyecto confirmada en panel y consulta; huella del archivo, commit y contenido
   exacto de la intervención revisados. No reutilizar la identidad por registros de prueba.
2. Decisión referenciada de VXG, constancia del RAT y textos de Privacidad coherentes con cada
   plazo y su activación. No considerar una firma o incorporación al RAT como acreditadas por
   la mera existencia del modelo o de la decisión interna.
3. Recuento de candidatos mediante **SELECT**, usando los mismos filtros del código, solo totales
   por clase de dato. `gsb.purgar_datos_caducados()` **no es una simulación**: no invocarla para
   diagnosticar. Tampoco llamar a `purgar-archivos` con una clave válida para hacer un ensayo.
4. Copia reciente íntegra, clave privada custodiada por VXG fuera de GitHub/Supabase y restauración
   comprobada en un entorno aislado. No descargar datos personales en claro a GitHub para probar.
   La restauración necesita un entorno de confianza con la clave; si no está disponible desde
   Android, este requisito se deja pendiente para el ordenador seguro.
5. Revisión de concurrencia de los borrados y reaperturas, incluido el riesgo del §6. Ensayos con
   datos ficticios en un entorno aislado, no con incidencias creadas en producción.
6. Preparación de una parada específica, responsable de vigilancia y comprobaciones posteriores.
   La autorización final debe señalar exactamente qué plazos se activan, sus valores, el SQL
   revisado y, si procede, función, secreto y tarea nuevos. No sirve una autorización genérica
   para «todas las purgas».

Preparar, revisar y actualizar documentación no requiere el ordenador del titular. La entrada de
secretos y una restauración local se posponen si no existe canal privado/entorno seguro disponible;
no se compensa esa ausencia reduciendo las protecciones.

## 4. Secuencia propuesta, todavía sin SQL de activación ejecutable

### 4.1 Activación de plazos en la base de datos

El futuro SQL debe ser **transaccional**, con guardas verificadas antes y después del cambio:

- identidad de proyecto y migraciones esperadas; abortar si no son inequívocas;
- tomar el bloqueo necesario para evitar cambios simultáneos de configuración y leer el estado
  actual; no dar por hecho que el cron esté parado;
- exigir las claves exactas, sin duplicados, con valores 365/30/365/1095 y aprobación previa falsa
  para las que se autoricen; abortar ante ausencia o discrepancia, sin actualizaciones amplias;
- cambiar únicamente esas claves, conservar sus valores y registrar referencia real de decisión,
  fecha y alcance en auditoría; comprobar el número exacto de filas modificadas;
- comprobar estado posterior y que horarios, roles y demás configuración permanezcan iguales;
- confirmar solo al satisfacer todas las guardas. Error → rollback de la configuración, sin
  reintentar ni activar otras categorías para sortearlo.

El futuro plan debe resolver cómo coordinar una purga que ya estuviera en ejecución y autorizar
la ventana concreta antes del siguiente cron. Una transacción de aprobación no revierte borrados
ya confirmados por otra transacción ni las operaciones de Storage.

### 4.2 Fotos rechazadas: pasos adicionales que siguen pendientes

No aprobar este plazo para aparentar una purga operativa mientras falten estas garantías:

1. Resolver o aceptar expresamente, tras evaluación, la carrera de reapertura descrita en §6.
2. Revisar el commit y configuración del despliegue `purgar-archivos`. El diseño actual autentica
   `x-gsb-purga` mediante comparación constante y rechaza sin secreto (503), clave incorrecta (401)
   y método distinto de POST (405); esto está comprobado en código, **no en producción**. No
   desactivar la verificación JWT como receta automática: el modo de autenticación que permita
   invocar el programador debe revisarse y autorizarse con sus protecciones completas.
3. Autorizar por separado `pg_net` si se mantiene el diseño cron → HTTP. Su ausencia actual es
   un bloqueo, no un permiso para instalarlo ni una razón para programar llamadas fallidas.
4. Definir un traspaso privado comprobado entre Vault y el secreto de función `GSB_PURGA_CLAVE`
   (al menos 32 caracteres aleatorios). **No está acreditado todavía ese canal.** No mostrar
   `vault.decrypted_secrets` en resultados, capturas, chat, logs o historial del SQL Editor; tampoco
   pegar una clave literal en una consulta persistida. Si el mecanismo disponible revela el valor
   al agente, posponer esta operación. El uso del secreto por el servidor no debe exponerlo al
   navegador ni llevarlo al repositorio.
5. Crear únicamente la tarea nueva revisada `gsb-purga-archivos`, propuesta a las **03:47 UTC**
   (`47 3 * * *`), separada del cron técnico. Comprobar antes por nombre si ya existe; ante una
   respuesta incierta, leer el estado antes de cualquier reintento. El desfase horario no garantiza
   por sí solo que termine el cron anterior: revisar duración y política de solapamiento.
6. Antes de habilitar el plazo, pruebas de rechazo sin clave/sin autorización y resultado agregado
   cero; no probar un borrado autorizado hasta completar los requisitos y autorización finales.
   Conservar evidencia de que no hay rutas, claves ni datos personales en respuestas y registros.

## 5. Vigilancia, fallo y parada

Tras una activación autorizada, comparar configuración y cron con el estado anterior, anotar hora
UTC y revisar la primera ejecución: resultado y recuentos por clase. Las tablas de registros y
respuestas HTTP se consultan con proyecciones revisadas que eviten contenidos privados, cabeceras
completas y rutas. Ningún artefacto parcial constituye una copia válida.

- Error en el SQL de configuración antes de confirmar: rollback; leer estado para distinguir
  aplicado/no aplicado, sin repetir automáticamente.
- Error o HTTP 207/500 de archivos: puede haber borrados parciales en Storage; detener nuevas
  ejecuciones según la parada autorizada y revisar metadatos. Si falla Storage, el código conserva
  la fila; si ya borró un archivo no existe rollback distribuido que lo recupere.
- Respuesta incierta: verificar estado y recuentos antes de repetir. No interpretar una tarea
  registrada o un HTTP 200 como prueba de que se han cumplido todos los plazos.
- La parada prevista debe deshabilitar **solo las nuevas categorías aprobadas** y, si existe,
  **solo el nuevo cron de archivos**; conservar `gsb-purga-diaria` y su limpieza técnica. Revisar
  trabajos en curso porque desprogramar no cancela necesariamente una ejecución ya iniciada.
- Marcar un plazo falso o retirar la tarea evita futuras ejecuciones; **no restaura lo borrado**.
  Restaurar una copia es otra intervención autorizada, aislada y con reaplicación de supresiones.

Este documento no contiene órdenes de parada ni de activación listas para ejecutar: deben
entregarse con el SQL concreto, el estado real y el alcance que VXG autorice.

## 6. Riesgos conocidos y bloqueos

- **Carrera foto/reapertura, bloqueo para automatizar fotos:** si se reabre una incidencia entre
  listar una foto caducada y borrarla, puede quedar pendiente sin archivo. La comprobación SQL
  posterior conserva la fila si dejó de ser rechazada, pero ya no puede recuperar el archivo.
  Resolver con un protocolo coordinado de estado/reserva y pruebas de concurrencia, o presentar
  el riesgo concreto para aceptación expresa de VXG antes de automatizar. No se considera seguro
  solo porque la ventana sea breve o hoy no haya fotografías.
- **Operaciones no atómicas:** Storage y la base de datos no comparten una transacción. Tras un
  fallo puede haberse borrado una copia del archivo y permanecer la otra; verificar antes de
  reintentar. El lote actual revisa como máximo 50 fotos por ejecución; vigilar el atraso sin
  aumentar el límite automáticamente.
- **Borrado relacional:** al eliminar incidencias no publicadas también se eliminan sus contactos
  y su historial según el código. VXG debe autorizar ese alcance, no solo el nombre de la tabla.
- **Conservación en copias:** el diseño contempla 90 días, condicionado a cuota y decisión final
  de retención. Si se activan, lo eliminado de producción puede seguir cifrado en una copia hasta
  su caducidad; RAT, Privacidad y restauración deben reflejarlo.
- **Estado actual:** sin `pg_net`, sin canal privado de secreto acreditado, sin primera copia y
  restauración comprobadas, sin solución/decisión de concurrencia y sin autorización final sobre
  SQL concreto. Preparación avanzada; activación pendiente.
