# Pruebas funcionales de aceptación para la puesta en servicio

Guion para comprobar, **desde un teléfono Android con Chrome**, que la plataforma funciona de
principio a fin antes de declararla operativa. Cada prueba necesita **autorización expresa**
(documento `GSB-NNN`) antes de ejecutarse en producción.

## Reglas obligatorias

- Todos los datos llevan la marca **PRUEBA** en el título y en la descripción (por ejemplo,
  «PRUEBA P-xx: bordillo ficticio»). Nada de datos personales reales: correo de contacto vacío o
  una dirección del equipo autorizada para pruebas.
- **No se publica nada.** Ninguna incidencia de prueba se publica en el mapa: se **rechaza**. La
  publicación y la retirada se prueban solo hasta el recuadro de confirmación y se pulsa
  **Cancelar**, salvo que una autorización expresa diga otra cosa (y en ese caso se retira en el
  mismo acto).
- Las fotografías de prueba no muestran personas, caras, matrículas ni lugares identificables:
  por ejemplo, una hoja en blanco con la palabra PRUEBA escrita a mano.
- Anotar en cada paso: fecha y hora, resultado («correcto» / «incorrecto») y el texto exacto de
  cualquier mensaje. No dar por superado un paso que no se ha visto.
- Al terminar, rechazar todas las incidencias de prueba creadas y anotar sus códigos públicos.

## Preparación

1. Teléfono Android con Chrome actualizado y conexión de datos o wifi.
2. Abrir la web en Chrome (no dentro de otra app). Comprobar que arriba se lee «Versión en
   desarrollo».
3. Para el equipo: app de autenticación (TOTP) configurada y contraseña de la cuenta.
4. Una hoja de registro (papel o nota) con las columnas: prueba, paso, hora, resultado, código.

## A. Ciudadanía

### A1. Comunicar una barrera sin foto

1. Pulsar **Menú** → **Comunicar una barrera**.
2. En «1. ¿Dónde está la barrera?», pulsar **Usar mi ubicación actual** y aceptar el permiso de
   Chrome. Esperado: el mensaje «Ubicación elegida con tu ubicación actual: …».
3. Alternativa sin GPS: mover el mapa con el dedo hasta que la cruz quede en un punto de
   Guadarrama y pulsar **Usar el centro del mapa como ubicación**. Esperado: «Ubicación elegida
   en el centro del mapa: …».
4. Referencia del lugar: «PRUEBA calle ficticia».
5. Tipo de barrera: cualquiera. Título: «PRUEBA A1 sin foto». Descripción: «PRUEBA: incidencia
   de aceptación, no es real».
6. No añadir fotos. Dejar el correo vacío.
7. Marcar «He leído la información de privacidad.» y pulsar **Enviar la incidencia**.
8. Esperado: «Incidencia recibida. ¡Gracias!», un **código público** (GSB-AAAA-NNNNNN) y un
   **código privado de seguimiento**. Pulsar **Copiar el código** y comprobar «Código copiado.».
   Anotar ambos códigos.
9. Comprobar en la portada que la incidencia **no** aparece en el mapa ni en el listado
   (está pendiente de moderación).

### A2. Comunicar una barrera con foto

Igual que A1, con título «PRUEBA A2 con foto» y además:

1. En «3. Fotografías», pulsar **Añadir fotografías desde la cámara o la galería** y hacer una
   foto de la hoja con la palabra PRUEBA.
2. Esperado: la vista previa y «Se ha añadido 1 fotografía. Total: 1 de 3.».
3. Probar **Quitar** y volver a añadirla.
4. Tras enviar, el recibo indica «Fotografías recibidas: 1 de 1.».

### A3. Errores del formulario

1. Abrir **Comunicar una barrera** y pulsar **Enviar la incidencia** sin rellenar nada.
2. Esperado: el recuadro «Hay N datos que revisar» con enlaces; al tocar uno, el cursor va al
   campo correspondiente. No se envía nada.
3. Escribir un correo sin marcar el consentimiento y enviar: esperado, un error que pide el
   consentimiento.

### A4. Seguimiento con el código privado

> **Bloqueado:** la base de datos tiene la función `api.consultar_seguimiento`, pero la web **no
> ofrece todavía ninguna página** para introducir el código privado y ver el estado. Esta
> prueba queda pendiente hasta que se autorice e implemente esa página. Mientras tanto, solo se
> comprueba que el código se muestra una vez en el recibo y se puede copiar (A1, paso 8).

Cuando exista: introducir el código de A1 y comprobar el estado «pendiente de revisión»; tras B4,
«rechazada». Un código inventado debe dar un mensaje que no revele nada.

### A5. Mapa, filtros y listado

1. En la portada, cambiar el filtro **Estado**. Esperado: cambia el recuento («N de M cumplen
   los filtros.») y el listado; la dirección de la página incluye el filtro.
2. Pulsar **Quitar los filtros**.
3. En el listado, pulsar **Ver en el mapa** en una incidencia publicada (si existe alguna real,
   solo mirar). Esperado: se abre su ventana en el mapa con «Ver la ficha completa».
4. Abrir la ficha y comprobar estado, código, fotos con descripción e historial.

## B. Equipo de moderación

### B1. Acceso con segundo factor (MFA)

1. Abrir la dirección de la web terminada en **/gestion/** (no hay enlace en el menú).
2. Escribir correo y contraseña. Esperado: se pide el **código de 6 cifras** de la app.
3. Escribir un código **incorrecto**. Esperado: mensaje de código no válido; no se entra.
4. Escribir el código correcto. Esperado: «Incidencias pendientes de revisión».
5. Cerrar la sesión y volver a entrar (comprobar que siempre se pide el código).

### B2. Moderar las fotografías

1. Localizar la incidencia «PRUEBA A2 con foto» por su código.
2. Rechazar la foto escribiendo un motivo («PRUEBA: foto de aceptación»). Esperado: la foto
   figura como rechazada. **No aprobarla** (aprobar la haría pública si después se publicara).

### B3. Publicar con confirmación (sin publicar)

1. En «PRUEBA A1 sin foto», escribir el comentario «PRUEBA: no publicar» y pulsar **Publicar
   sin fotografías**.
2. Esperado: el recuadro «Confirmar la publicación de GSB-…» con el botón **Confirmar la
   publicación** desactivado.
3. Escribir un código **distinto**: el botón sigue desactivado.
4. Pulsar **Cancelar**. Esperado: el recuadro se cierra y la incidencia sigue pendiente.
   **No confirmar.**

### B4. Rechazar

1. En cada incidencia de prueba (A1, A2 y las de A3 si se enviaron), escribir el comentario
   «PRUEBA de aceptación: no es una barrera real» y pulsar **Rechazar** (el botón de la
   incidencia).
2. Esperado: el aviso de rechazo; la incidencia sale de la bandeja; sus fotos pendientes quedan
   rechazadas (P-34).
3. Comprobar en la portada que no aparece en el mapa ni en el listado.

### B5. Retirar una publicación (solo administración)

Solo con autorización expresa y únicamente sobre una incidencia de PRUEBA publicada para esta
prueba en un entorno que no sea producción. En producción, comprobar solo hasta el recuadro:

1. Pulsar **Publicadas** → **Retirar de la publicación** en una incidencia.
2. Esperado: se piden el **motivo** (mínimo 10 caracteres) y el **código**; **Confirmar la
   retirada** está desactivado hasta completarlos.
3. Pulsar **Cancelar**. Esperado: nada cambia.

Con una cuenta de rol `moderador`, comprobar que **no** aparece la lista «Publicadas».

## C. Cierre

1. Rechazadas todas las incidencias de prueba (anotar códigos).
2. El mapa y el listado públicos no muestran ninguna incidencia de PRUEBA.
3. Entregar la hoja de registro en un informe `GSB-NNN`, distinguiendo lo **verificado** de lo
   **no verificado** o **bloqueado** (A4).
