# ADR-0024 · Activaciones expresas y serialización de las operaciones de equipo

- **Estado:** Propuesta (GSB-199, GSB-204), pendiente de revisión.
- **Fecha:** 09/12/2026.

## Contexto

Hay tres trabajos preparados que no deben surtir efecto en producción antes de su autorización.

1. **Equipo (P-31) y P-40.** La sección «Equipo» se retiró en la puesta en servicio. Si dos cuentas de administración
   se revocaban o se rebajaban a la vez, podía no quedar ninguna. Las pruebas de concurrencia lo reproducen.
2. **Copias (P-41).** El flujo diario ya se ejecuta y solo dependía de que existieran los secretos. Si alguien los
   añadía por error, empezaría a copiar sin autorización y sin que Privacidad lo contara.
3. **Cabecera del cliente (P-27).** No se sabe qué cabecera es fiable hasta hacer el diagnóstico.

## Decisión

- **P-40:** se crea la migración `20261209100000`. Usa `lock table gsb.miembros_equipo in share row exclusive mode`,
  que solo frena las escrituras del equipo, y repite la comprobación del rol ya dentro del bloqueo. Además, rechaza
  cualquier cambio que deje cero administraciones. Se aplica con SQL manual 17, cuya huella no depende de datos
  borrables.
- **Interruptores explícitos, apagados por defecto, con un valor exacto:**
  - `GSB_EQUIPO = activado` para mostrar la sección «Equipo»;
  - `GSB_COPIAS = activadas` para hacer copias, que además exige Privacidad actualizada (`copiasCifradasDesde`);
  - `GSB_IP_CLIENTE` para elegir la cabecera del cliente. Sin el secreto, el comportamiento es idéntico al código
    autorizado.
- **Configuración a medias:** termina en **rojo**, para que se vea, en lugar de quedarse en silencio.

## Consecuencias

- El código se puede fusionar y desplegar sin cambiar el comportamiento de producción. Cada activación es un paso
  separado, autorizado y reversible: borrar la variable o el secreto.
- `enviar-incidencia` cambia en el repositorio (P-27). La versión desplegada solo debe coincidir con el código
  autorizado en cada momento. La utilidad `scripts/comparar-funcion-desplegada.mjs` lo comprueba.
- Con la PR fusionada y SQL 17 sin aplicar, el panel no muestra «Equipo», porque la variable no existe. El orden
  queda documentado en `docs/autenticacion-pendientes.md` §5.3.
