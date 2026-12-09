# Guía de moderación

Destinataria: la cuenta de administración de VXG (`secretariageneralvxg@gmail.com`).
Dirección del panel: <https://barreras.vecinosporguadarrama.es/gestion/>. La antigua dirección de github.io redirige
a esta (GSB-115).

> **Estado actual (GSB-197, 09/12/2026):**
>
> - **Recepción abierta** (GSB-178). Las comunicaciones de la ciudadanía llegan a la bandeja y **nunca** se publican
>   sin moderación.
> - **Limpieza de producción terminada (GSB-196, segunda sesión).** Se eliminaron seis incidencias y siete
>   fotografías de prueba. La auditoría quedó con 30 registros y conserva los 17 anteriores. El contador de
>   incidencias quedó en 6.
> - Los apartados 2, 3 y 6 son **históricos**: describen incidencias de prueba que ya no están en producción.
>   **No repetir.**
> - La moderación diaria está en los apartados 4, 5 y 7.
>
> **Estado anterior (GSB-073, 05/12/2026):**
>
> - Pasos 0 y 1 completados en producción por la persona titular: contraseña, TOTP y acceso con
>   rol `administrador`.
> - Paso 2 completado por Work: las dos incidencias técnicas están rechazadas. **No repetir.**
>   - Verificado desde fuera para `GSB-2026-000001`: estado «rechazada» a las 12:54 UTC; 0
>     incidencias y 0 fotos públicas.
>   - `GSB-2026-000002` no se puede comprobar desde fuera, por falta de recibo. Consta la
>     evidencia de Work.

## Antes de empezar (requisitos técnicos)

1. La cuenta existe en Supabase Auth. Está creada por invitación y **todavía no tiene
   contraseña**: se crea en el paso 0.
   - Corrección de GSB-064/GSB-065: hasta la versión con `/gestion/activar/`, la web no tenía
     ninguna pantalla para elegir la contraseña desde la invitación.
2. La cuenta figura en `gsb.miembros_equipo` con el rol `administrador`
   (`supabase/manual/05-intervencion-unica.sql`). Sin este paso, el panel muestra «Sin permisos».
3. Los ajustes de Supabase Auth de `docs/configuracion-auth-supabase.md` (URL de redirección,
   plantillas de correo y contraseña mínima de 12) están hechos y la web con `/gestion/activar/`
   está publicada.
4. Una app de autenticación en el móvil: Google Authenticator, Microsoft Authenticator u otra
   compatible con TOTP.

## 0. Crear la contraseña (activación de la cuenta)

La contraseña la elige **solo la persona titular**, en su navegador. Nadie la pide ni la guarda.

1. Abrir el panel y pulsar **«¿Has olvidado la contraseña o no la has creado todavía?»**.
2. Escribir el correo de la cuenta → **Enviar el enlace**. La respuesta es la misma exista o no la
   cuenta.
3. Abrir el correo «Crear o restablecer tu contraseña» y pulsar el enlace. Si no llega, mirar la
   carpeta de correo no deseado.
4. En la página «Activar la cuenta del equipo», pulsar **Continuar**. El enlace no se gasta hasta
   ese momento.
5. Escribir dos veces una contraseña de **12 caracteres como mínimo** (mejor, una frase de varias
   palabras) → **Guardar la contraseña**.
6. La web vuelve al panel con el aviso «Contraseña guardada». Seguir con el apartado 1.

Si aparece «No se puede usar este enlace», el enlace ha caducado o ya se usó: pedir otro desde el
punto 1. No hace falta borrar ni reinvitar la cuenta. Un enlace de invitación con la plantilla
nueva funciona igual: lleva a la misma página.

## 1. Primer acceso y verificación en dos pasos (obligatoria)

1. Abrir el panel y escribir el **correo** y la **contraseña** → **Entrar**.
2. Aparece «Verificación en dos pasos». Es el primer acceso: escanear el **código QR** con la
   app de autenticación (o escribir la **clave** que aparece debajo).
3. Escribir el **código de 6 cifras** que muestra la app → **Verificar**.
4. A partir de ahora, cada acceso pide la contraseña y el código de 6 cifras. Sin el segundo
   factor no se puede ver la bandeja, los datos de contacto ni las fotografías en cuarentena.

## 2. Rechazar las dos incidencias de prueba (histórico)

Son envíos técnicos del 3/12/2026, marcados como PRUEBA. **No se deben publicar.** (Texto
histórico: este paso ya está hecho. Desde GSB-073 el panel pide confirmación para publicar y la
administración puede retirar una publicación; ver §4 y §5.)

| Código            | Título                       | Fotografía                  |
| ----------------- | ---------------------------- | --------------------------- |
| `GSB-2026-000001` | PRUEBA TÉCNICA - NO PUBLICAR | 1 en cuarentena (pendiente) |
| `GSB-2026-000002` | PRUEBA E2E - NO PUBLICAR     | 1 en cuarentena (pendiente) |

Para cada una, en «Incidencias pendientes de revisión»:

1. Comprobar el **Código** de la ficha.
2. En la fotografía: escribir en «Motivo del rechazo»
   «Prueba técnica, no es una barrera real» y pulsar **Rechazar** (el de la fotografía).
3. En «Comentario de la decisión», escribir
   «PRUEBA técnica del lanzamiento. No es una barrera real.»
4. Pulsar **Rechazar**: el botón blanco de la incidencia, en el recuadro azul, a la **derecha**
   de «Publicar sin fotografías». **Nunca** el botón azul de la izquierda: tras rechazar la foto,
   «Publicar sin fotografías» queda habilitado y **no pide confirmación** (P-30).
5. Comprobar el aviso «Incidencia GSB-2026-00000N rechazada.» y que desaparece de la bandeja.

Las fotografías rechazadas se eliminarán con la purga diaria a los 30 días **solo cuando VXG
apruebe ese plazo** (P-25). Mientras tanto, se conservan en la cuarentena privada.

## 3. Comprobación posterior (histórico)

- Mapa y listado públicos: no aparece ninguna de las dos.
- Seguimiento con el código privado: estado «rechazada», no visible en el mapa.

## 4. Moderación habitual (vigente desde GSB-075)

1. **Fotografías primero.** Para cada foto: describir la barrera en «Texto alternativo» y
   **Aprobar**, o escribir el motivo y **Rechazar** (la foto).
2. **Comentario de la decisión** (obligatorio; queda en el historial).
3. **Publicar** (o «Publicar sin fotografías») **no publica todavía**: abre el recuadro
   «Confirmar la publicación de GSB-…». Escribir el **código de la incidencia** tal como aparece en
   la ficha y pulsar **Confirmar la publicación**. «Cancelar» cierra el recuadro sin enviar nada.
4. **Rechazar** la incidencia rechaza también sus fotografías pendientes (motivo «Incidencia
   rechazada: …») y retira del almacenamiento público las que ya estuvieran aprobadas (P-34). Ya
   no hace falta rechazar antes cada foto.

## 5. Retirar una incidencia publicada por error (solo administración)

Es una medida **excepcional**. Queda registrada a nombre de quien la hace, con el motivo, en el
historial de la incidencia y en la auditoría. Requiere que esté aplicada la migración
`20261205100000` (P-35); si no lo está, el panel lo avisa y no cambia nada.

1. En el panel, pulsar **Publicadas** (en «Listas del panel»; solo aparece con rol
   `administrador`).
2. Localizar la incidencia por su **Código** (se puede abrir «Ver la ficha pública» para
   comprobarla).
3. Pulsar **Retirar de la publicación**.
4. Escribir el **motivo** (mínimo 10 caracteres; por ejemplo «Publicada por error: es un envío de
   prueba») y, en el segundo campo, el **código** de la incidencia.
5. Pulsar **Confirmar la retirada** y comprobar el aviso «Incidencia GSB-… retirada de la
   publicación.».
6. Comprobar en el mapa y el listado públicos que ya no aparece. La incidencia queda como
   «rechazada» y su seguimiento privado lo muestra así.

Si el aviso añade «no se han podido retirar N archivo(s) del almacenamiento público», avisar a la
administración técnica: los archivos se borran a mano en Supabase → Storage → `fotos-publicas`
(la ruta figura en la auditoría, acción `retirar_publicacion`).

## 6. Prueba P-33: rechazar `GSB-2026-000003` (GSB-075, histórico)

> **Hecho:** la incidencia figura como «rechazada» desde el 05/12/2026 a las 13:55 UTC
> (verificado desde fuera). **No repetir.**

Es la incidencia de prueba de extremo a extremo enviada desde la web el 05/12/2026:
«PRUEBA P-33 - NO PUBLICAR», con 1 fotografía pendiente. **No se debe publicar.**

1. Entrar en el panel con la contraseña y el código TOTP.
2. En «Incidencias pendientes de revisión», comprobar que el **Código** es `GSB-2026-000003`, que
   se ve la fotografía (un rectángulo verde liso) y que figura «1 pendientes».
3. En «Comentario de la decisión», escribir «PRUEBA P-33. No es una barrera real.».
4. Pulsar **Rechazar** (el botón blanco de la incidencia). No hace falta rechazar antes la foto:
   el panel la rechaza automáticamente (P-34).
5. Comprobar el aviso «Incidencia GSB-2026-000003 rechazada.» y que la bandeja queda vacía.
6. Avisar a la dirección técnica para completar la verificación del seguimiento.

## 7. Envíos de prueba y comunicaciones dudosas (GSB-197)

Desde la limpieza de GSB-196, la bandeja debe contener **solo comunicaciones reales**.

1. **No se hacen pruebas en producción** sin autorización expresa de la dirección. Las pruebas automáticas usan datos
   ficticios y no tocan Supabase (ADR-0017).
2. Si llega un envío que parece de prueba (por ejemplo, con «PRUEBA» en el texto, una foto lisa o sin relación con
   una barrera), **nunca se publica**. Hay que:
   - escribir en «Comentario de la decisión» el motivo, por ejemplo «Envío de prueba, no es una barrera real.»;
   - pulsar **Rechazar** (el botón blanco de la incidencia);
   - avisar a la dirección técnica.
3. Rechazar **no borra** los datos. El borrado definitivo depende de las purgas, que siguen sin activar (P-44 y P-45),
   o de una intervención autorizada en Supabase, como la de GSB-196. Esa intervención la hace la segunda sesión, nunca
   el panel.
4. Ante una comunicación real dudosa (ubicación imprecisa, descripción incompleta), conviene **no publicarla** hasta
   aclararla. Si la persona dejó un correo de contacto, se le puede escribir desde el buzón de Secretaría General. Si
   no, se rechaza explicando el motivo en el comentario.
5. Si se publica algo por error, se retira con el apartado 5.
