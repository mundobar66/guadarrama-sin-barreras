# Catálogo y matriz de permisos (fase F1)

**Identidades:**

- **anon**: visitante sin sesión.
- **autenticado sin rol**: tiene sesión, pero no está en `gsb.miembros_equipo`.
- **moderador** y **administrador**: rol activo **y** MFA verificado (`aal = aal2`).
- **servidor**: `service_role`, solo desde Edge Functions; nunca desde el navegador.

Un miembro **sin MFA** (`aal1`) o **revocado** tiene los mismos permisos que un autenticado sin rol.

Los roles se comprueban **en cada llamada contra la tabla**, no contra el JWT, así que la revocación es inmediata.

## Funciones (RPC)

| Operación                                                                                                   | anon | autenticado sin rol | moderador | administrador | servidor |
| ----------------------------------------------------------------------------------------------------------- | :--: | :-----------------: | :-------: | :-----------: | :------: |
| `api.categorias`, `api.incidencias_publicas`, `api.incidencia_publica`                                      |  ✅  |         ✅          |    ✅     |      ✅       |    —     |
| `api.consultar_seguimiento` (código privado; límite de intentos)                                            |  ✅  |         ✅          |    ✅     |      ✅       |    —     |
| `api.mi_perfil`                                                                                             |  ❌  |         ✅          |    ✅     |      ✅       |    —     |
| `api.bandeja_moderacion`                                                                                    |  ❌  |         ❌          |    ✅     |      ✅       |    —     |
| `api.cambiar_estado` (con reglas de la máquina de estados)                                                  |  ❌  |         ❌          |    ✅     |      ✅       |    —     |
| `api.actualizar_incidencia`                                                                                 |  ❌  |         ❌          |    ✅     |      ✅       |    —     |
| `api.moderar_foto`                                                                                          |  ❌  |         ❌          |    ✅     |      ✅       |    —     |
| `api.registrar_actuacion` / `api.registrar_comprobacion`                                                    |  ❌  |         ❌          |    ✅     |      ✅       |    —     |
| `api.ver_contacto` (auditado; 30 por hora y persona)                                                        |  ❌  |         ❌          |    ✅     |      ✅       |    —     |
| `api.verificar_historial`                                                                                   |  ❌  |         ❌          |    ✅     |      ✅       |    —     |
| `api.asignar_rol` / `api.revocar_rol` (nunca sobre uno mismo)                                               |  ❌  |         ❌          |    ❌     |      ✅       |    —     |
| `api.actualizar_configuracion` (salvo la sal)                                                               |  ❌  |         ❌          |    ❌     |      ✅       |    —     |
| `api.retirar_publicacion` (aal2, motivo; historial y auditoría; ADR-0020)                                   |  ❌  |         ❌          |    ❌     |      ✅       |    —     |
| `gsb.registrar_incidencia`, `gsb.registrar_foto`, `gsb.marcar_foto_procesada`, `gsb.purgar_datos_caducados` |  ❌  |         ❌          |    ❌     |      ❌       |    ✅    |

## Tablas (acceso directo)

Nadie de la web (anon ni authenticated) tiene privilegios de INSERT, UPDATE, DELETE o TRUNCATE
sobre ninguna tabla de `gsb`. Toda escritura pasa por las funciones anteriores.

| Tabla                                                                                                                                         | anon | autenticado sin rol |          moderador           |        administrador         |
| --------------------------------------------------------------------------------------------------------------------------------------------- | :--: | :-----------------: | :--------------------------: | :--------------------------: |
| `incidencias` (sin la columna del hash), `incidencia_categorias`, `categorias`, `fotos`, `actuaciones`, `comprobaciones`, `historial_estados` |  ❌  |       0 filas       |           lectura            |           lectura            |
| `contactos`                                                                                                                                   |  ❌  |         ❌          | ❌ (solo `api.ver_contacto`) | ❌ (solo `api.ver_contacto`) |
| `miembros_equipo`                                                                                                                             |  ❌  |    solo su fila     |         solo su fila         |           lectura            |
| `auditoria`                                                                                                                                   |  ❌  |       0 filas       |           0 filas            |           lectura            |
| `configuracion` (sin la sal)                                                                                                                  |  ❌  |       0 filas       |           0 filas            |           lectura            |
| `contadores_codigo`, `intentos_seguimiento`                                                                                                   |  ❌  |         ❌          |              ❌              |              ❌              |

❌ = permiso denegado · 0 filas = RLS filtra todo.

## Almacenamiento

| Bucket                             |             anon             | autenticado sin rol | moderador/admin con MFA | servidor |
| ---------------------------------- | :--------------------------: | :-----------------: | :---------------------: | :------: |
| `fotos-cuarentena` (privado)       |              ❌              |         ❌          |         lectura         |   todo   |
| `fotos-publicas` (público por URL) | lectura por URL, sin listado |        ídem         |          ídem           |   todo   |

Subir, modificar o borrar objetos: **solo el servidor**, en los dos buckets.

## Almacenamiento: retirada de archivos públicos (GSB-073)

El equipo (moderación o administración, con aal2) puede leer y borrar de `fotos-publicas` **solo**
los objetos cuya foto está rechazada y no la usa ninguna otra foto (`gsb.foto_publica_retirable`).
Las fotos publicadas no se pueden borrar desde la web.
