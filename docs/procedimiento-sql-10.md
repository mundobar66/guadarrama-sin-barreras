# Procedimiento del SQL 10 en producción: aplicación, verificación y recuperación (GSB-131)

Proyecto: `gfijpxokvfbekuqxyjgm`. Migración: `20261207100000_conservacion_y_copias.sql` (P-44, P-45 y
rol `gsb_copias`, GSB-124). **Ejecutar solo con autorización expresa.**

| Archivo                                        | Qué hace                                                                       | Escribe |
| ---------------------------------------------- | ------------------------------------------------------------------------------ | :-----: |
| `supabase/manual/11-estado-migracion-10.sql`   | Consulta de estado: APLICADA, NO APLICADA, INESPERADO o BASE INCORRECTA        |   No    |
| `supabase/manual/10-conservacion-y-copias.sql` | Aplica la migración **una sola vez**, todo o nada, verificada antes del COMMIT |   Sí    |
| `supabase/manual/12-reversion-10.sql`          | Reversión de emergencia del código (no de los datos)                           |   Sí    |

Los tres los genera `scripts/sql-manual/generar-10.mjs` a partir de las migraciones. **No se editan
a mano**: una prueba unitaria lo comprueba. Se aplican las garantías de GSB-078 y GSB-089 (SQL 07),
con estas novedades:

- **aplicación única**;
- plazos sin aprobar;
- pg_cron sin cambios;
- privilegios y pertenencias del rol `gsb_copias`.

**No activa ninguna purga, no programa nada en pg_cron y no activa `gsb_copias`**, que sigue sin
poder iniciar sesión.

## 1. Qué comprueba la consulta 11 (y 10 y 12 antes del COMMIT)

1. **Identidad** del proyecto: la base se llama `postgres` y existe la huella de `GSB-2026-000001`
   y `000002`.
2. **Requisito:** está aplicada la migración `20261205100000` (SQL 07). La `20261205120000` (P-37) no
   está aplicada en producción y **no hace falta**. La fila 15 lo indica como dato informativo.
3. **Cuerpo de las 7 funciones**, idéntico al de la migración (MD5 de `pg_proc.prosrc`). En el
   estado previo, `gsb.impedir_modificacion` y `gsb.purgar_datos_caducados` deben ser idénticas a
   las de producción.
   - **Única normalización:** CRLF → LF (GSB-089).
   - Un CR suelto, un espacio o cualquier cambio de lógica dan **INESPERADO**.
4. `SECURITY DEFINER` o `INVOKER` según corresponda, `search_path` vacío y el mismo propietario que
   las tablas.
5. **Permisos efectivos de todos los roles no superusuarios**, herencia y PUBLIC incluidos. Solo
   pueden ejecutar:
   - `service_role`: la purga y las dos funciones del servidor;
   - `gsb_copias`: `gsb.copias_tablas_sin_politica()`;
   - el propietario: lo demás.
6. **Rol `gsb_copias`:**
   - atributos: sin superusuario, sin crear roles ni bases, sin replicación, sin saltarse RLS,
     `noinherit`, 2 conexiones como máximo y `default_transaction_read_only=on`;
   - **pertenencias:** no es miembro de ningún rol, y su único miembro posible es el propietario
     (`postgres`). Desde PostgreSQL 16, quien crea un rol sin ser superusuario queda como miembro
     administrador de ese rol;
   - **privilegios:** uso del esquema `gsb` sin `CREATE` y lectura de **todas** sus tablas;
   - no puede **escribir en ninguna tabla** de la base;
   - no puede leer nada de `auth`, `storage`, `vault`, `api`, `cron`, `net`, `public`, etc.;
   - no puede ejecutar ninguna función `SECURITY DEFINER` de `gsb` ni de `api`, salvo
     `copias_tablas_sin_politica`. Esto es importante: `default_transaction_read_only` es solo un
     valor por defecto, que el rol podría cambiar;
   - tiene los privilegios por defecto para las tablas futuras.
7. **Políticas `copias_lectura`:** exactamente una por tabla de `gsb`, de solo lectura, solo para
   `gsb_copias` y con `true`. Ninguna otra política menciona a `gsb_copias`.
8. Siguen activos los **6 disparadores de solo inserción** del historial, la auditoría, las
   actuaciones y las comprobaciones.
9. **Informativas:**
   - plazos de conservación y cuáles están aprobados (debe decir `NINGUNO`);
   - tareas de pg_cron (nombre, horario y si están activas);
   - si existen pg_net y Vault;
   - marcas `aplicar_sql_10` y `revertir_sql_10`;
   - huella MD5 de la migración registrada.

10 añade, antes del COMMIT:

- **Previas** (si falla alguna, aborta sin cambiar nada):
  - el estado es `NO APLICADA`;
  - **ningún plazo de conservación está aprobado**;
  - no existe la tarea `gsb-purga-archivos`.
- **Posteriores:**
  - los 2 plazos nuevos existen **sin aprobar**;
  - `gsb_copias` **sin inicio de sesión**;
  - no cambian las incidencias, las fotos, los contactos, el historial, el equipo, los factores
    MFA, los demás roles y sus pertenencias, las demás funciones de `gsb` y `api` (cuerpo y
    permisos), las demás políticas, la configuración previa ni **pg_cron**;
  - la auditoría anterior queda intacta y solo se añade una marca.

Bloquea la escritura en incidencias, fotos, contactos, historial, equipo, configuración y auditoría
durante unos segundos (`lock_timeout` de 15 s). Un envío simultáneo espera; no se pierde.

### Registro verificable de aplicación única

- La marca `aplicar_sql_10` de la auditoría guarda la **huella MD5 de la migración** aplicada (con
  los finales de línea normalizados) y el estado previo.
- La consulta 11 la compara con la del repositorio (fila 17).
- Si la migración ya está `APLICADA`, 10 **aborta sin tocar nada**: no se puede aplicar dos veces.

## 2. Ejecución (Work, en el SQL Editor; Chrome en Android con «Versión para ordenador»)

Cada archivo se abre en GitHub, en la rama `main` → **Raw**. Mantén pulsado el texto →
**Seleccionar todo** → **Copiar**. Después, en Supabase → **SQL Editor → New query**, pégalo
**completo** y pulsa **Run**.

1. Ejecutar **11**. Debe decir `NO APLICADA`, con la fila 12 en `NINGUNO`. Con cualquier otro
   resultado, **detenerse** y copiar la tabla.
2. Ejecutar **10** completo y leer el resultado:
   - **Tabla con todo «OK»** y la última fila «INTERVENCIÓN COMPLETADA»: aplicado.
   - **ERROR que empieza por «ABORTADO»**: ROLLBACK, no se ha aplicado nada. Copiar el mensaje y no
     reintentar.
   - **Cualquier otra cosa** (otro error, tiempo agotado, corte, pantalla en blanco): resultado
     **INCIERTO**. Pasar a la recuperación (§3).
3. Ejecutar **11** otra vez. Debe decir `APLICADA`, con la fila 8 en «sin activar (nologin)» y la
   12 en `NINGUNO`.
4. Comunicar **solo** las tablas de resultados. No contienen datos personales: solo recuentos,
   nombres de tareas y huellas.

## 3. Recuperación tras el COMMIT (respuesta perdida o dudosa)

PostgreSQL aplica todo o nada: o el COMMIT se ejecutó, con todo verificado, o no hay ningún cambio.

1. **No** volver a ejecutar 10 a ciegas. Ejecutar **11**, que es de solo lectura.
2. Según el resultado:
   - `APLICADA`: terminado. La marca con la huella prueba que el COMMIT se ejecutó tras pasar todas
     las verificaciones. Repetir 10 abortaría sin cambiar nada.
   - `NO APLICADA`: no se aplicó nada. Se puede ejecutar 10 de nuevo.
   - `INESPERADO` o `BASE INCORRECTA`: detenerse, copiar la tabla y no ejecutar ni 10 ni 12.

### Reversión (solo si se decide deshacer la migración)

Con autorización expresa y solo desde `APLICADA`, ejecutar **12**:

- quita las políticas `copias_lectura`, los privilegios y el rol `gsb_copias`;
- borra las 5 funciones nuevas;
- restaura las dos funciones previas;
- borra las 2 claves de plazo nuevas.

Aborta en dos casos:

- si `gsb_copias` tiene una sesión abierta (una copia en curso);
- si alguno de los plazos nuevos ya está aprobado.

**No toca datos** ni borra filas de la auditoría. Después, 11 dice `NO APLICADA (revertida)` y 10
se puede volver a aplicar.

## 4. Pruebas realizadas (GSB-131)

`tests/db/sql-manual-10.test.ts`, en PostgreSQL local y en el CI (15 y 17). La plantilla reproduce
producción: todas las migraciones salvo `20261205120000` y `20261207100000`, más datos ficticios
«PRUEBA». 15 escenarios:

- ejecución correcta (27 comprobaciones en «OK»);
- 11 en una transacción `READ ONLY`;
- **aplicación única** (la segunda ejecución aborta sin cambios);
- otra base o huella incorrecta;
- **plazo ya aprobado**;
- rol `gsb_copias` creado de antemano;
- **función de escritura ejecutable por PUBLIC**, que `gsb_copias` podría usar (ROLLBACK);
- política ajena que concede algo a `gsb_copias` (ROLLBACK);
- cambio de la configuración durante la intervención (ROLLBACK);
- **finales de línea**: los tres archivos con CRLF y la función de producción guardada con CRLF;
- cambio real en una función: `INESPERADO`;
- respuesta perdida tras el COMMIT;
- reversión y reaplicación;
- límites de la reversión.

En todos los casos de aborto se comprueba que **no cambia nada**.

En local, la base no se llama `postgres` (la condición se sustituye por `true`, y una prueba
demuestra que sin sustituirla todo aborta). Los roles son de todo el servidor, así que cada copia
usa un nombre de rol propio.

**NO VERIFICADO en producción:**

- los privilegios reales que concede PUBLIC en los esquemas de Supabase. Si alguno diera a
  `gsb_copias` más de lo esperado, 10 **abortaría con ROLLBACK** y diría cuál es;
- la pertenencia automática de `postgres` al rol nuevo.
