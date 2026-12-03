# Guía de moderación · primer acceso y rechazo de las incidencias de prueba

Destinataria: la cuenta de administración de VXG (`secretariageneralvxg@gmail.com`).
Dirección del panel: <https://mundobar66.github.io/guadarrama-sin-barreras/gestion/>

## Antes de empezar (requisitos técnicos)

1. La cuenta existe en Supabase Auth y tiene contraseña propia (la eligió la persona titular
   desde la invitación; nadie más la conoce).
2. La cuenta figura en `gsb.miembros_equipo` con el rol `administrador`
   (`supabase/manual/05-intervencion-unica.sql`). Sin este paso, el panel muestra «Sin permisos».
3. Una app de autenticación en el móvil: Google Authenticator, Microsoft Authenticator u otra
   compatible con TOTP.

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
4. Pulsar **Rechazar** (el botón de la incidencia, **no** «Publicar»).
5. Comprobar el aviso «Incidencia GSB-2026-00000N rechazada.» y que desaparece de la bandeja.

Las fotografías rechazadas se eliminan a los 30 días con la purga diaria.

## 3. Comprobación posterior

- Mapa y listado públicos: no aparece ninguna de las dos.
- Seguimiento con el código privado: estado «rechazada», no visible en el mapa.
