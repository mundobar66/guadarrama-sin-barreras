# Guía de moderación · primer acceso y rechazo de las incidencias de prueba

Destinataria: la cuenta de administración de VXG (`secretariageneralvxg@gmail.com`).
Dirección del panel: <https://mundobar66.github.io/guadarrama-sin-barreras/gestion/>

> **Estado (GSB-073, 05/12/2026):**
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

## 2. Rechazar las dos incidencias de prueba

Son envíos técnicos del 3/12/2026, marcados como PRUEBA. **No se deben publicar** (una
incidencia publicada no se puede retirar).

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

## 3. Comprobación posterior

- Mapa y listado públicos: no aparece ninguna de las dos.
- Seguimiento con el código privado: estado «rechazada», no visible en el mapa.
