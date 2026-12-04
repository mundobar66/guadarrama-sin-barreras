/**
 * Utilidades puras del acceso del equipo de moderación (GSB-065). Sin dependencias del navegador
 * ni de Supabase, para poder probarlas de forma aislada (tests/unit/acceso-gestion.test.ts).
 */

/** Longitud mínima de la contraseña del equipo (P-28). Supabase debe exigir lo mismo. */
export const CONTRASENA_MIN = 12;
/** Supabase Auth (bcrypt) no admite contraseñas de más de 72 bytes. */
export const CONTRASENA_MAX_BYTES = 72;

/** Tipos de enlace que acepta la página de activación. Ningún otro. */
export type TipoEnlace = 'invite' | 'recovery';

export type EnlaceActivacion =
  /** Enlace recomendado: `?token_hash=…&type=…`. No se consume hasta pulsar «Continuar». */
  | { tipo: 'token'; tokenHash: string; type: TipoEnlace }
  /** Enlace antiguo (plantilla por defecto): Supabase ya lo verificó y entrega la sesión en `#`. */
  | { tipo: 'sesion'; accessToken: string; refreshToken: string; type: TipoEnlace }
  /** Supabase devolvió un error (enlace caducado, ya usado…). */
  | { tipo: 'error'; codigo: string }
  | { tipo: 'ninguno' };

const TIPOS: readonly string[] = ['invite', 'recovery'];
const TOKEN_HASH = /^[A-Za-z0-9_-]{16,200}$/;
const TOKEN_SESION = /^[A-Za-z0-9._-]{8,4096}$/;
const CODIGO_ERROR = /^[a-z0-9_]{1,64}$/;

function parametros(texto: string): URLSearchParams {
  return new URLSearchParams(texto.replace(/^[?#]/, ''));
}

/**
 * Interpreta el enlace del correo a partir de `location.search` y `location.hash`.
 * Cualquier valor con un formato inesperado se descarta (no se envía a ningún sitio).
 */
export function leerEnlaceActivacion(search: string, hash: string): EnlaceActivacion {
  const q = parametros(search);
  const h = parametros(hash);

  const error = h.get('error_code') ?? q.get('error_code') ?? h.get('error') ?? q.get('error');
  if (error !== null) {
    return { tipo: 'error', codigo: CODIGO_ERROR.test(error) ? error : 'desconocido' };
  }

  const tokenHash = q.get('token_hash');
  const tipoQ = q.get('type') ?? '';
  if (tokenHash !== null) {
    if (TOKEN_HASH.test(tokenHash) && TIPOS.includes(tipoQ)) {
      return { tipo: 'token', tokenHash, type: tipoQ as TipoEnlace };
    }
    return { tipo: 'error', codigo: 'enlace_no_valido' };
  }

  const accessToken = h.get('access_token');
  const refreshToken = h.get('refresh_token');
  const tipoH = h.get('type') ?? '';
  if (accessToken !== null || refreshToken !== null) {
    if (
      accessToken !== null &&
      refreshToken !== null &&
      TOKEN_SESION.test(accessToken) &&
      TOKEN_SESION.test(refreshToken) &&
      TIPOS.includes(tipoH)
    ) {
      return { tipo: 'sesion', accessToken, refreshToken, type: tipoH as TipoEnlace };
    }
    return { tipo: 'error', codigo: 'enlace_no_valido' };
  }

  return { tipo: 'ninguno' };
}

/**
 * ¿Trae el fragmento (`#…`) un resultado de Supabase Auth para invitación o recuperación?
 * Se usa en la portada (Site URL) para reenviarlo a la página de activación.
 */
export function esFragmentoDeAcceso(hash: string): boolean {
  const h = parametros(hash);
  if (h.has('error_code')) return true;
  return h.has('access_token') && TIPOS.includes(h.get('type') ?? '');
}

/** Validación de la contraseña nueva. Devuelve el mensaje de error o `null` si es válida. */
export function validarContrasena(clave: string, repetida: string): string | null {
  if ([...clave].length < CONTRASENA_MIN) {
    return `La contraseña debe tener al menos ${CONTRASENA_MIN} caracteres.`;
  }
  if (new TextEncoder().encode(clave).length > CONTRASENA_MAX_BYTES) {
    return 'La contraseña es demasiado larga (máximo 72 caracteres sin tildes ni símbolos especiales).';
  }
  if (clave.trim() !== clave) {
    return 'La contraseña no puede empezar ni terminar con espacios.';
  }
  if (clave !== repetida) return 'Las dos contraseñas no coinciden.';
  return null;
}

/** Mensaje en español para un error de Supabase Auth (por código o, en su defecto, por texto). */
export function mensajeErrorAcceso(e: unknown): string {
  const err = (e ?? {}) as { code?: string; message?: string; status?: number };
  const codigo = err.code ?? '';
  const m = err.message ?? '';
  switch (codigo) {
    case 'otp_expired':
    case 'flow_state_expired':
    case 'flow_state_not_found':
    case 'bad_jwt':
    case 'session_not_found':
    case 'session_expired':
    case 'refresh_token_not_found':
    case 'refresh_token_already_used':
    case 'access_denied':
    case 'enlace_no_valido':
      return 'El enlace no es válido, ha caducado o ya se ha usado. Pide uno nuevo desde el panel con «¿Has olvidado la contraseña o no la has creado todavía?».';
    case 'weak_password':
      return `La contraseña no cumple los requisitos de seguridad. Usa al menos ${CONTRASENA_MIN} caracteres; mejor, una frase de varias palabras.`;
    case 'same_password':
      return 'La contraseña nueva debe ser distinta de la anterior.';
    case 'insufficient_aal':
    case 'mfa_verification_failed':
    case 'mfa_challenge_expired':
      return 'El código no es válido o ha caducado.';
    case 'reauthentication_needed':
      return 'Por seguridad, pide un enlace nuevo desde el panel y úsalo en cuanto lo recibas.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Se han hecho demasiadas solicitudes. Espera unos minutos y vuelve a intentarlo.';
    case 'invalid_credentials':
      return 'Correo o contraseña incorrectos.';
    case 'email_not_confirmed':
      return 'Tu cuenta todavía no está activada. Pulsa «¿Has olvidado la contraseña o no la has creado todavía?» para recibir un enlace.';
    case 'user_banned':
      return 'Esta cuenta está bloqueada. Contacta con la administración.';
  }
  if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/Invalid TOTP|invalid code|expired/i.test(m)) return 'El código no es válido o ha caducado.';
  if (/multifactor|aal2/i.test(m)) return 'Necesitas verificar el segundo factor.';
  if (/reservada|permission/i.test(m)) return 'Tu cuenta no tiene permiso para esta operación.';
  if (err.status === 429) {
    return 'Se han hecho demasiadas solicitudes. Espera unos minutos y vuelve a intentarlo.';
  }
  return m || 'Ha ocurrido un error.';
}

/** Mensaje neutro tras pedir el enlace: idéntico exista o no la cuenta (no revela altas). */
export const MENSAJE_RECUPERACION_ENVIADA =
  'Si ese correo pertenece a una cuenta del equipo de moderación, recibirás en unos minutos un enlace para crear tu contraseña. Úsalo cuanto antes, porque caduca. Revisa también la carpeta de correo no deseado.';
