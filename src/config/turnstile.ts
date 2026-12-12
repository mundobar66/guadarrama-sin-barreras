/**
 * Cloudflare Turnstile (P-15/P-23/P-51, ADR-0026). Plan gratuito, APAGADO por defecto.
 *
 * La clave del SITIO es pública: sale de la variable del repositorio `GSB_TURNSTILE_SITIO` en
 * deploy.yml. La clave SECRETA solo vive en el secreto `GSB_TURNSTILE_SECRETO` de las funciones
 * del servidor. Sin clave del sitio no se carga nada de Cloudflare.
 */
const clave = (process.env.NEXT_PUBLIC_GSB_TURNSTILE_SITIO ?? '').trim();

export const claveSitioTurnstile = clave;
export const turnstileActivado = /^[0-9][A-Za-z0-9_-]{10,}$/.test(clave);
export const URL_SCRIPT_TURNSTILE =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
