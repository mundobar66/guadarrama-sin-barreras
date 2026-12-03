# ADR-0008 · Supabase gratuito y Turnstile pendiente de evaluación

- **Estado:** Aceptada para fases posteriores (GSB-002) · **Fecha:** 03/12/2026

## Decisión

- Supabase en **plan gratuito**, sin pagos y **sin mecanismos artificiales para evitar la pausa
  por inactividad**. Se acepta que el proyecto se pause y haya que reactivarlo a mano.
- Región de la UE (por concretar cuando se cree el proyecto, que necesita una acción humana).
- Cloudflare Turnstile como antispam inicial, **condicionado a pruebas de accesibilidad** (teclado,
  lectores de pantalla, sin desafíos visuales obligatorios) y a la revisión de privacidad.
  Alternativa si no las supera: honeypot, límite por IP con hash y moderación previa.

## Consecuencias

No se crean cuentas ni credenciales en F0. Crear el proyecto de Supabase será una acción humana en F1.
