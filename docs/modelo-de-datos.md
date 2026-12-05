# Modelo de datos (fase F1)

Migraciones en `supabase/migrations/` (aplicadas en orden, cada una en su transacción):

| Migración                           | Contenido                                                                                                                               |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `20261203100000_fundamentos.sql`    | Esquemas `gsb` y `api`, tipos, configuración, equipo, auditoría y funciones de autorización                                             |
| `20261203100100_incidencias.sql`    | Categorías, incidencias, contactos, fotos, actuaciones, comprobaciones, historial, códigos, máquina de estados y funciones del servidor |
| `20261203100200_almacenamiento.sql` | Buckets `fotos-cuarentena` (privado) y `fotos-publicas`, y políticas de `storage.objects`                                               |
| `20261203100300_api.sql`            | Funciones RPC públicas, de equipo y de administración, y privilegios de ejecución                                                       |

## Esquemas

- **`gsb`**: todas las tablas. **No debe exponerse** en la API de Supabase.
- **`api`**: funciones invocables desde la web (RPC). En Supabase hay que añadirlo a _Exposed schemas_.

## Tablas

| Tabla                       | Clasificación                                                                | Contenido                                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `gsb.incidencias`           | Pública una vez publicada (salvo `codigo_seguimiento_hash` y `nota_interna`) | Código público, título, descripción, coordenadas, referencia del lugar, perfiles afectados, estado, gravedad, notas y fechas     |
| `gsb.incidencia_categorias` | Pública                                                                      | Relación N:M: **una incidencia puede tener varias categorías** sin duplicarse                                                    |
| `gsb.categorias`            | Pública (si está activa)                                                     | Catálogo ampliable (15 iniciales, GSB-008 §3)                                                                                    |
| `gsb.contactos`             | **Privada**                                                                  | Nombre, email y teléfono opcionales, con fecha de consentimiento. Sin acceso directo para nadie                                  |
| `gsb.fotos`                 | Cuarentena (privada) → pública si se aprueba                                 | Tipo (`antes`/`despues`), estado de moderación, rutas, `procesada_en` (recodificada en entorno de confianza) y texto alternativo |
| `gsb.actuaciones`           | Pública si `publica = true`                                                  | Autor `vxg` o `ayuntamiento` (este último **exige acreditación**). Solo inserción                                                |
| `gsb.comprobaciones`        | Interna                                                                      | Resultado (`resuelta`/`parcial`/`no_resuelta`), método y foto «después» opcional. Solo inserción                                 |
| `gsb.historial_estados`     | Interna (la API pública expone solo estado y fecha)                          | Cada cambio de estado con comentario, autor y **cadena de hashes**. Solo inserción                                               |
| `gsb.miembros_equipo`       | **Administrativa**                                                           | Rol (`moderador`/`administrador`), activo, alta y revocación                                                                     |
| `gsb.auditoria`             | **Administrativa**                                                           | Toda operación del equipo (quién, con qué rol, qué y cuándo). Solo inserción                                                     |
| `gsb.configuracion`         | **Administrativa**                                                           | Plazos de conservación, límites del municipio y límites de uso                                                                   |
| `gsb.contadores_codigo`     | Técnica                                                                      | Contador anual del código público                                                                                                |
| `gsb.intentos_seguimiento`  | Técnica                                                                      | Intentos fallidos de consulta de seguimiento (cliente seudonimizado con hash y sal)                                              |

Perfiles de accesibilidad (`gsb.perfil_accesibilidad`, varios por incidencia): movilidad reducida,
discapacidad física, visual, auditiva o cognitiva, personas mayores y carritos infantiles.

## Códigos

| Código                     | Formato                                                                                                                | Uso                                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Público**                | `GSB-AAAA-NNNNNN` (secuencial por año, seguro con peticiones simultáneas)                                              | Identifica la incidencia en el mapa y en la ficha. **Nunca sirve como credencial**                            |
| **Privado de seguimiento** | 26 caracteres en base32 de Crockford (128 bits de `gen_random_bytes`), mostrados como `XXXXX-XXXXX-XXXXX-XXXXX-XXXXXX` | Lo recibe solo quien comunica la incidencia, **una única vez**. En la base de datos solo se guarda su SHA-256 |

## Ciclo de vida (máquina de estados)

```
pendiente_revision ─┬─> publicada ─┬─> documentada ─┬─> comunicada ─┬─> en_proceso ─┐
                    │              │                │              │               │
                    ├─> rechazada  │                └───────────────┴───────────────┴─> solucionada
                    └─> duplicada  └─> (comunicada / en_proceso / solucionada / duplicada)
rechazada ─> pendiente_revision     en_proceso ─> comunicada     solucionada ─> en_proceso (reapertura)
```

Reglas que aplica la base de datos (disparador `gsb.validar_cambio_incidencia`):

- **Publicar** exige al menos una categoría y una foto «antes» aprobada, o que conste que no se pudo aportar foto.
- **Solucionada** exige una comprobación con resultado `resuelta`, registrada después de la última reapertura.
- **Duplicada** exige remitir a otra incidencia válida.
- Todo cambio de estado lleva un comentario y queda en el historial y en la auditoría.
- `id`, códigos y fecha de creación son inmutables.
- Las coordenadas deben estar dentro de los límites configurados del municipio. **Provisional:** es un
  rectángulo; hay que sustituirlo por el polígono oficial (RF-02).

## Fotografías

1. Recepción en `fotos-cuarentena` (privado) → fila en `gsb.fotos` con estado `pendiente` (servidor).
2. Validación y recodificación en entorno de confianza (Edge Function, F3/F4) → `gsb.marcar_foto_procesada`
   con la ruta en `fotos-publicas`.
3. Moderación (`api.moderar_foto`): aprobar exige estar procesada y tener texto alternativo; rechazar exige motivo.
4. Máximo 6 fotos por tipo e incidencia, incluso con subidas simultáneas.
5. Al pasar una incidencia a «rechazada» o «duplicada», sus fotos pendientes o aprobadas se
   rechazan en la misma transacción (disparador `incidencias_cerrar_fotos`, P-34, ADR-0020).
6. Retirada excepcional de una publicación: `api.retirar_publicacion` (solo administración) la
   pasa a «rechazada» con motivo, historial y auditoría (ADR-0020).

## Conservación de datos

Plazos en `gsb.configuracion`, **provisionales y pendientes de aprobación por VXG**
(`aprobado_por_vxg = false`). `gsb.purgar_datos_caducados()` (solo el servidor) **no borra nada**
mientras el plazo correspondiente no esté aprobado. Los registros técnicos de intentos de
seguimiento se purgan siempre a los 7 días.
