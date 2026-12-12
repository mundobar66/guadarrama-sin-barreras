# Activar Cloudflare Turnstile (gratuito) · GSB-223

Decisión: [ADR-0026](decisiones/ADR-0026-turnstile.md). Estado: **preparado y desactivado**.

## 1. Requisitos

- Una cuenta gratuita de Cloudflare (no exige tarjeta ni contratar nada).
- Redesplegar `enviar-incidencia` y `recuperar-incidencias` con el código de `main`. Lo hace Claude
  Supabase. Sin el secreto, el comportamiento es idéntico al actual.

## 2. Pasos (teléfono Android, Chrome; «Versión para ordenador» si hace falta)

1. Abrir <https://dash.cloudflare.com/sign-up>, crear la cuenta y entrar en **Turnstile → Add widget**.
2. Nombre `Guadarrama sin barreras`. En «Hostname», `barreras.vecinosporguadarrama.es`. En «Widget mode»,
   **Managed**. Pulsar **Create**.
3. Se muestran dos claves:
   - **Site Key** (pública): en GitHub, _Settings → Secrets and variables → Actions → Variables_, variable
     `GSB_TURNSTILE_SITIO`. Después, _Actions → Desplegar en GitHub Pages → Run workflow_.
   - **Secret Key** (secreta): **no se pega en el chat**. Cuando la web ya muestre la comprobación, crear en
     Supabase el secreto `GSB_TURNSTILE_SECRETO` (_Edge Functions → Secrets_).
4. Probar una comunicación real y pedir un enlace de recuperación, si está activa.

## 3. Desactivar

Borrar el secreto `GSB_TURNSTILE_SECRETO` en Supabase (efecto inmediato) y después la variable
`GSB_TURNSTILE_SITIO` en GitHub, y volver a desplegar.
