# ADR-0020 · Confirmación de publicación, fotos de incidencias cerradas y retirada (GSB-073)

- **Estado:** propuesta (pendiente de revisión).
- **Fecha:** 2026-12-05.

## Contexto

- **P-30:** «Publicar» estaba junto a «Rechazar» y publicaba con un solo toque, sin posibilidad de
  deshacerlo. Es un riesgo real en un teléfono.
- **P-34:** al rechazar una incidencia con fotos pendientes, esas fotos quedaban en cuarentena sin
  poder moderarse, porque la bandeja solo muestra incidencias pendientes. Las fotos aprobadas de
  una incidencia rechazada seguían copiadas en el almacenamiento público (`aprobar-foto` las copia
  al aprobarlas, antes de publicar la incidencia).
- **Retirada:** la máquina de estados no permite pasar de un estado público a «rechazada»
  (`gsb.transicion_permitida`). Una publicación errónea no tenía salida sin SQL manual.

## Decisión

1. **Confirmación escrita (P-30).** Publicar exige escribir el código de la incidencia
   (`codigoConfirmado`: sin distinguir mayúsculas ni espacios en los extremos). Se ha preferido a
   un diálogo «¿Seguro?», que se acepta por inercia. Es HTML normal (fieldset con leyenda), sin
   ventanas modales, y el foco va al campo del código.
2. **P-34 en dos capas.**
   - El panel rechaza las fotos pendientes antes que la incidencia y borra después los archivos
     públicos de las aprobadas. Funciona sin migración.
   - La base de datos lo garantiza con el disparador `incidencias_cerrar_fotos`
     (`AFTER UPDATE OF estado`) para «rechazada» y «duplicada», en la misma transacción. La
     migración regulariza los casos anteriores, con una fila `regularizar_foto_p34` por foto.
3. **Retirada como vía excepcional, no como transición general.** `api.retirar_publicacion`:
   - solo la puede usar la administración con aal2 (`gsb.exigir_administrador`);
   - exige un motivo de al menos 10 caracteres y una incidencia en estado público;
   - activa un indicador de transacción (`gsb.retirada_publicacion`) que solo
     `gsb.validar_cambio_incidencia` reconoce, y solo si además `gsb.es_administrador()`;
   - pasa a «rechazada»: el historial encadenado registra «Publicación retirada: …» con el
     usuario, y la auditoría registra el código, el estado anterior, el motivo y las rutas
     públicas.
     `gsb.transicion_permitida` no cambia: ni un moderador ni `api.cambiar_estado` pueden retirar.
4. **Archivos públicos.** Dos políticas de `storage.objects` permiten al equipo (aal2) leer y
   borrar de `fotos-publicas` **solo** objetos cuya foto está rechazada y ninguna otra la usa
   (`gsb.foto_publica_retirable`). Las fotos publicadas no se pueden borrar desde el navegador.
   El borrado lo hace el panel después de la transacción. Si falla, lo avisa y la ruta queda en la
   auditoría.
5. **Producción:** `supabase/manual/07-p34-y-retirada.sql` aplica la migración literal en una
   transacción, comprueba antes la huella del proyecto y verifica antes del COMMIT que no cambian
   incidencias, miembros, factores MFA ni fotos ajenas.

## Consecuencias

- Una retirada no borra nada de la base de datos: la incidencia queda «rechazada» y trazable.
- Una incidencia reabierta tras un rechazo conserva sus fotos rechazadas (P-37).
- El borrado real en Supabase Storage con las nuevas políticas está verificado en local con el
  servidor real de Storage (GSB-078). Falta la prueba controlada en producción (P-36).

## Addendum GSB-078 · SQL manual verificable y recuperable

- 07 (versión 2), 08 (estado, solo lectura) y 09 (reversión) los genera
  `scripts/sql-manual/generar-07.mjs` y comparten la misma consulta de estado.
- 07 exige, **antes del COMMIT**, que el estado sea APLICADA:
  - cuerpos de las funciones idénticos por MD5;
  - permisos efectivos de todos los roles, incluida la herencia;
  - conjunto y predicados exactos de todas las políticas de Storage.
    Además exige que los datos ajenos no cambien. Deja una marca en la auditoría.
- Una respuesta perdida se resuelve con 08, nunca reejecutando a ciegas.
  Procedimiento: `docs/procedimiento-sql-07.md`.
