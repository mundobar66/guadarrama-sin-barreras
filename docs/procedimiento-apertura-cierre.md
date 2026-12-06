# Procedimiento de apertura y cierre de emergencia de la recepción (GSB-124)

La recepción tiene **dos cerraduras independientes**, y las dos deben estar en el mismo estado:

| Cerradura    | Dónde                                   | Cerrada                                                  | Abierta                              |
| ------------ | --------------------------------------- | -------------------------------------------------------- | ------------------------------------ |
| **Servidor** | Supabase → Edge Functions → Secrets     | Sin el secreto `GSB_RECEPCION` (o con otro valor)        | `GSB_RECEPCION` = `abierta`          |
| **Web**      | `src/config/legal.ts` (bases jurídicas) | Bases en `null`: aviso «Recepción temporalmente cerrada» | Bases aprobadas: formulario (PR #19) |

Lo que de verdad protege es el **servidor**: aunque alguien llame a la función sin pasar por la
web, con la cerradura del servidor cerrada responde 503 **antes de leer el envío** y no registra
nada. La web solo evita que la ciudadanía vea un formulario que no funcionaría.

## Comprobación verificable (sin registrar nada)

```bash
node scripts/verificar-recepcion.mjs --esperado cerrada   # o --esperado abierta
```

- **Servidor:** envía un POST con un cuerpo **no válido**. Nunca se envían datos de una
  incidencia, así que no se puede crear ninguna.
  - Cerrada: HTTP **503** «La recepción de incidencias está cerrada temporalmente».
  - Abierta: HTTP **400** «Formato de envío no válido». La función llega a leer el cuerpo y lo
    rechaza sin tocar la base de datos.
- **Web:** descarga `/comunicar/` y comprueba si muestra el aviso o el formulario.
- Termina con «RESULTADO: CORRECTO» (salida 0) solo si las dos cerraduras están en el estado
  esperado.

**Sin ordenador**, desde el teléfono:

- la web se comprueba abriendo `https://barreras.vecinosporguadarrama.es/comunicar/`;
- el servidor solo se puede comprobar con el script, que ejecuta Claude.

### Estado verificado el 06/12/2026 (GSB-125)

| Comprobación                                              | Resultado                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------ |
| POST con texto no válido                                  | 503 con el mensaje de cierre; CORS del dominio institucional |
| POST multipart con datos inválidos (sin cierre daría 400) | 503: el cierre actúa antes de validar                        |
| OPTIONS                                                   | 204                                                          |
| `/comunicar/`                                             | Aviso «Recepción temporalmente cerrada»                      |
| `verificar-recepcion.mjs --esperado cerrada`              | CORRECTO                                                     |

## Apertura (solo con la aprobación de VXG y la autorización expresa de la dirección)

Requisitos previos (`docs/requisitos-lanzamiento.md`):

- bases jurídicas aprobadas;
- DPA de Supabase;
- compromiso firmado;
- ficha del Registro de Actividades.

1. **Antes:** Claude ejecuta `verificar-recepcion.mjs --esperado cerrada` → CORRECTO.
2. **Servidor (Work):** Supabase → **Edge Functions → Secrets → Add new secret**: nombre
   `GSB_RECEPCION`, valor `abierta` (en minúsculas, sin espacios) → **Save**.
3. **Web (Claude):** fusiona la PR #19 y espera a que el despliegue y su verificación posterior
   terminen en verde. Esa verificación comprueba el formulario y las bases, **sin enviar nada**.
4. **Después:** Claude ejecuta `verificar-recepcion.mjs --esperado abierta` → CORRECTO.
5. **Si el paso 4 no da CORRECTO:** cierre de emergencia (abajo) y revisión.

Entre los pasos 2 y 3 el servidor acepta envíos, pero la web aún no muestra el formulario. Ese
estado es el mismo que había antes de GSB-118 y dura solo lo que tarda el despliegue.

## Cierre de emergencia (abuso, incidente o decisión de VXG)

Cualquier persona con acceso de administración a Supabase, sin esperar a nadie:

1. **Servidor, inmediato:** Supabase → **Edge Functions → Secrets** → borrar `GSB_RECEPCION` (o
   cambiar su valor). La función lo lee **en cada petición**, sin volver a desplegar.
   - **NO VERIFICADO** en este proyecto: que Supabase aplique el cambio de secreto sin desplegar,
     y en cuánto tiempo. Lo dice su documentación.
   - **Alternativa garantizada:** desplegar de nuevo la función (Edge Functions →
     `enviar-incidencia` → Code → **Deploy updates**, sin cambiar nada).
2. **Comprobación:** Claude ejecuta `verificar-recepcion.mjs`. El servidor debe dar CERRADA.
   - Mientras la web siga abierta, el resultado será «NO COINCIDE»: es lo esperado hasta el paso 3.
   - Nunca se prueba enviando una incidencia, ni real ni de prueba.
3. **Web (Claude, con autorización):** PR que vuelve a poner las bases en `null` en
   `src/config/legal.ts`, o `git revert` de la PR #19. Con el servidor cerrado, el formulario que
   aún se vea muestra el mensaje de cierre al enviar: no se pierde nada ni se registra nada.
4. **Después:** `verificar-recepcion.mjs --esperado cerrada` → CORRECTO.

Lo ya recibido no se borra al cerrar: sigue en moderación y no se publica sin revisión.
