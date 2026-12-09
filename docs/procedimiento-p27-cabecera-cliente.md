# Procedimiento · P-27 (cabecera que identifica al cliente) y verificación de `enviar-incidencia`

**Estado: preparado (GSB-199/204), SIN DESPLEGAR.** Las comprobaciones en Supabase las hace la segunda sesión
(GSB-168). Desplegar la función o añadir secretos requiere autorización expresa.

## 1. Problema

El límite de envíos por cliente de `enviar-incidencia` usa el **primer valor de `x-forwarded-for`**. Si el proxy de
Supabase conserva el valor que manda el navegador, un atacante puede poner uno distinto en cada envío. Así esquiva el
límite por cliente y puede agotar el límite **global** de 300 envíos por hora, lo que bloquearía la recepción para
todo el mundo.

El mismo criterio usa la base de datos (`api`, con `request.headers` de PostgREST) para el límite de
`consultar_seguimiento`. Ese caso es menos grave: la consulta tiene además una pausa local y no bloquea la recepción.
Corregirlo requiere una migración aparte.

## 2. Solución preparada (código)

`identificarCliente` (`supabase/functions/enviar-incidencia/index.ts`) admite ahora un modo, que se lee del secreto
`GSB_IP_CLIENTE` de la función:

| Modo                        | Clave del cliente                                                           |
| --------------------------- | --------------------------------------------------------------------------- |
| sin definir o `xff-primero` | primer valor de `x-forwarded-for`: **idéntico al código autorizado actual** |
| `xff-ultimo`                | último valor de `x-forwarded-for`, el que añade el último proxy             |
| `cf-connecting-ip`          | cabecera que fija Cloudflare; el cliente no puede imponerla                 |
| `x-real-ip`                 | cabecera que fija el proxy, si existe                                       |

Si la cabecera elegida falta, la clave queda vacía y solo actúa el límite global, como hasta ahora cuando no llega
ninguna cabecera.

Desplegar este código **sin** el secreto no cambia el comportamiento. Pruebas: `tests/unit/funciones-servidor.test.ts`
(P-27).

## 3. Diagnóstico (solo lectura; segunda sesión)

El **09/12/2026 a las 11:27:05 UTC**, esta sesión envió una única petición anónima de sonda:

- destino: `POST /functions/v1/enviar-incidencia`;
- cabecera señuelo `X-Forwarded-For: 192.0.2.123` (red reservada para documentación, RFC 5737);
- cuerpo no válido.

La respuesta fue **HTTP 400**: se rechazó antes de registrar nada, sin crear ninguna incidencia ni contar para el
límite.

En los registros de la función (_Edge Functions → enviar-incidencia → Logs_, o `function_edge_logs`), localizar esa
petición y anotar **solo «sí» o «no»** a estas preguntas. No se copian direcciones IP reales al informe:

1. ¿`x-forwarded-for` empieza por `192.0.2.123`? Si es así, el primer valor **es falseable**.
2. ¿`x-forwarded-for` tiene más de un valor y el último **no** es `192.0.2.123`?
3. ¿Existe `cf-connecting-ip` y **no** vale `192.0.2.123`?
4. ¿Existe `x-real-ip` y **no** vale `192.0.2.123`?

Si los registros no muestran las cabeceras, el diagnóstico queda **NO VERIFICABLE** por esta vía. En ese caso, la
dirección decide si autoriza una versión de diagnóstico de la función.

## 4. Decisión y activación (con autorización)

- Respuesta 1 = «no»: el valor actual es fiable. P-27 se cierra sin cambios.
- Respuesta 1 = «sí»: elegir el primer modo con respuesta «sí» en este orden: `cf-connecting-ip` (3), `x-real-ip` (4)
  o `xff-ultimo` (2).
- Activación:
  1. desplegar la nueva versión de `enviar-incidencia` desde `main`;
  2. comprobar con la utilidad del §5 que coincide con el código autorizado;
  3. añadir el secreto `GSB_IP_CLIENTE` con el modo elegido;
  4. ejecutar `node scripts/verificar-recepcion.mjs --esperado abierta`.
- Vuelta atrás: borrar el secreto `GSB_IP_CLIENTE`.

Turnstile (P-23) sigue siendo la protección de fondo frente a robots. Se hará después, con las pruebas de
accesibilidad.

## 5. Verificar que la función desplegada es la autorizada (GSB-204)

La versión **5** de `enviar-incidencia` debe coincidir con el código autorizado en GSB-118, el commit **`499d446`**. Ese
código no cambió hasta esta PR. SHA-256 del archivo con LF:
`bbe413ab2655818d26d2a722e4938b0df9df7765d3cd3309d3c0f434e6a6a201`.

1. La segunda sesión obtiene el código desplegado (`get_edge_function` o descarga desde el panel) y lo guarda como
   archivo.
2. Ejecuta:
   `node scripts/comparar-funcion-desplegada.mjs --funcion enviar-incidencia --archivo <archivo> --ref 499d446`.
3. «RESULTADO: COINCIDE»: la versión 5 es la autorizada. «NO COINCIDE»: la utilidad muestra las primeras líneas
   distintas; avisar a la dirección y no volver a desplegar sin revisar.

Si el panel guarda la función en varios archivos o la reempaqueta, se compara solo `index.ts`. La utilidad no lee ni
muestra secretos, porque las funciones los toman del entorno.

**NO VERIFICADO desde esta sesión:** esta sesión no tiene acceso a Supabase.
