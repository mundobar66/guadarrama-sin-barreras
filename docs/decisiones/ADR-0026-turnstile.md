# ADR-0026 · Cloudflare Turnstile contra envíos automáticos

- **Estado:** Aceptada (GSB-223). Desarrollada y probada; **desactivada** hasta su activación expresa.
- **Fecha:** 12/12/2026.

## Contexto

Los límites por IP seudonimizada (`cf-connecting-ip`), los límites globales y las trampas para robots
frenan el abuso, pero no distinguen a una persona de un programa. El plan ya preveía Turnstile (ADR-0018,
P-15, P-23). Turnstile tiene un plan gratuito, no exige resolver imágenes y Cloudflare declara que su reto es
accesible. Esa afirmación no está verificada en este proyecto: falta la prueba con lectores de pantalla.

## Decisión

- **Web:** el componente `Turnstile` solo se monta si existe la variable del repositorio `GSB_TURNSTILE_SITIO`
  (clave pública). Se usa en el formulario de comunicación y en «Recuperar mis incidencias». Sin la variable,
  no se carga nada de Cloudflare. Cada testigo vale para un solo envío; tras un error se pide otro.
- **Servidor:** `enviar-incidencia` y `recuperar-incidencias` solo exigen el testigo si existe el secreto
  `GSB_TURNSTILE_SECRETO`. Lo comprueban con `siteverify`, incluida la IP del cliente, con 8 s como máximo.
  **Fallan cerrado**: si Cloudflare no responde, se rechaza el envío con un mensaje claro.
- **Orden de activación:** primero la web (variable y despliegue) y después el secreto. Al revés, se
  rechazarían todos los envíos.
- **Desactivación urgente:** borrar el secreto (efecto inmediato) y después la variable.

## Consecuencias

- Privacidad menciona a Cloudflare solo cuando la web lo tiene activo.
- Riesgo de accesibilidad: hay que probar el reto con TalkBack, VoiceOver y NVDA antes de activarlo, o justo
  después (`docs/pruebas-lectores-pantalla.md`).
- Las dos funciones cambian. Las versiones desplegadas (`enviar-incidencia` v7 y `recuperar-incidencias` v1)
  no tienen este código: sin el secreto se comportan igual, pero hay que redesplegarlas antes de activarlo.
