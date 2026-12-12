# ADR-0025 · Recuperación de incidencias por correo

- **Estado:** Aceptada (GSB-219). Desarrollada y probada; **desactivada** hasta su activación expresa.
- **Fecha:** 12/12/2026.

## Contexto

Quien pierde el código privado de seguimiento no puede consultar su incidencia. El mandato de
continuidad pide recuperar por correo, sin cuenta, todas las incidencias de una dirección, sin revelar
si una dirección tiene incidencias y sin guardar ni enviar en claro los códigos privados.

## Decisión

- **Enlace temporal, no códigos.** La función del servidor `recuperar-incidencias` pide a la base de
  datos un testigo aleatorio de 256 bits. La base solo guarda su resumen SHA-256 y el resumen con sal
  del correo. El testigo caduca a los 30 minutos; uno nuevo invalida el anterior. El enlace muestra el
  estado y las fechas de **todas** las incidencias de ese correo, nunca el código privado ni los datos de
  contacto. Los códigos privados siguen guardándose solo como resumen, como hasta ahora.
- **Fragmento de la URL.** El testigo va en `#t=…`: el navegador no lo envía al servidor de páginas ni en
  `Referer`. La página lo borra de la barra de direcciones y lo manda en el cuerpo de un POST.
- **Respuesta única.** «Solicitar» responde siempre 202 con el mismo mensaje. El correo se envía en segundo
  plano (`EdgeRuntime.waitUntil`), así que ni el contenido ni el tiempo de respuesta dependen de que el
  correo exista.
- **Límites** en la base de datos, con bloqueo consultivo (sin carreras): 5 solicitudes por cliente y hora
  (IP seudonimizada según `GSB_IP_CLIENTE`), 3 enlaces por correo y hora (en silencio, exista o no), 100
  globales por hora y 20 consultas con enlace no válido por cliente y hora. Trampa para robots. Registros
  borrados al cabo de un día.
- **Correo** por SMTP con TLS implícito (465) a través del servidor del dominio de VXG
  (`mail.vecinosporguadarrama.es`), con un cliente mínimo sin dependencias. La contraseña solo vive en el
  secreto `GSB_SMTP_CLAVE` de la función.
- **Interruptores (ADR-0024), apagados por defecto:** secreto `GSB_RECUPERACION = activada` en la función
  (si no, 503 sin tocar la base) y variable del repositorio `GSB_RECUPERACION = activada` para la web (si no,
  no se anuncia y la página dice «no disponible»). Sin `GSB_SMTP_CLAVE` también responde 503.

## Alternativas descartadas

- Reenviar los códigos privados: exigiría guardarlos en claro.
- Cuenta de usuario o enlace mágico de Supabase Auth: crea cuentas para la ciudadanía y mezcla el equipo con
  el público.
- Servicio de correo externo (Resend, etc.): no contratar servicios; el dominio de VXG ya tiene buzón.

## Consecuencias

- Dos tablas nuevas en `gsb` (sin políticas RLS; incluidas automáticamente en la copia cifrada).
- Privacidad, formulario y consentimiento cambian su texto **solo** cuando el interruptor de la web está activo.
- Riesgo residual: si el buzón del dominio no tiene SPF, DKIM y DMARC correctos, los correos pueden ir a no
  deseado (NO VERIFICADO; ver `docs/recuperacion-por-correo.md`).
