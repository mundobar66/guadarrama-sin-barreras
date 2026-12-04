import { describe, expect, it } from 'vitest';
import {
  CONTRASENA_MIN,
  MENSAJE_RECUPERACION_ENVIADA,
  esFragmentoDeAcceso,
  leerEnlaceActivacion,
  mensajeErrorAcceso,
  validarContrasena,
} from '@/lib/gestion/acceso';

// Valores ficticios con el formato de Supabase. No son tokens reales.
const HASH = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwcnVlYmEifQ.firma-de-prueba';

describe('leerEnlaceActivacion', () => {
  it('reconoce el enlace recomendado con token_hash (invitación y recuperación)', () => {
    expect(leerEnlaceActivacion(`?token_hash=${HASH}&type=invite`, '')).toEqual({
      tipo: 'token',
      tokenHash: HASH,
      type: 'invite',
    });
    expect(leerEnlaceActivacion(`?token_hash=pkce_${HASH}&type=recovery`, '').tipo).toBe('token');
  });

  it('rechaza tipos distintos de invite y recovery (p. ej. magiclink, signup, email_change)', () => {
    for (const t of ['magiclink', 'signup', 'email_change', 'email', '']) {
      expect(leerEnlaceActivacion(`?token_hash=${HASH}&type=${t}`, '')).toEqual({
        tipo: 'error',
        codigo: 'enlace_no_valido',
      });
    }
  });

  it('rechaza token_hash con formato inesperado', () => {
    for (const h of ['corto', `${HASH}<script>`, 'a'.repeat(201), `${HASH}%20`]) {
      expect(
        leerEnlaceActivacion(`?token_hash=${encodeURIComponent(h)}&type=invite`, '').tipo,
      ).toBe('error');
    }
  });

  it('reconoce el enlace antiguo con la sesión en el fragmento', () => {
    expect(
      leerEnlaceActivacion(
        '',
        `#access_token=${JWT}&expires_in=3600&refresh_token=abcdefghij12&token_type=bearer&type=invite`,
      ),
    ).toEqual({ tipo: 'sesion', accessToken: JWT, refreshToken: 'abcdefghij12', type: 'invite' });
  });

  it('exige access_token, refresh_token y un tipo admitido en el fragmento', () => {
    expect(leerEnlaceActivacion('', `#access_token=${JWT}&type=invite`).tipo).toBe('error');
    expect(
      leerEnlaceActivacion('', `#access_token=${JWT}&refresh_token=abcdefghij12&type=signup`).tipo,
    ).toBe('error');
  });

  it('traslada los errores de Supabase (enlace caducado o ya usado)', () => {
    expect(
      leerEnlaceActivacion(
        '',
        '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
      ),
    ).toEqual({ tipo: 'error', codigo: 'otp_expired' });
    expect(leerEnlaceActivacion('?error_code=<b>', '')).toEqual({
      tipo: 'error',
      codigo: 'desconocido',
    });
  });

  it('sin parámetros no hay enlace', () => {
    expect(leerEnlaceActivacion('', '')).toEqual({ tipo: 'ninguno' });
    expect(leerEnlaceActivacion('?activada=1', '#contenido')).toEqual({ tipo: 'ninguno' });
  });
});

describe('esFragmentoDeAcceso (redirección desde la portada)', () => {
  it('detecta invitaciones, recuperaciones y errores de Supabase', () => {
    expect(esFragmentoDeAcceso(`#access_token=${JWT}&refresh_token=x&type=invite`)).toBe(true);
    expect(esFragmentoDeAcceso(`#access_token=${JWT}&refresh_token=x&type=recovery`)).toBe(true);
    expect(esFragmentoDeAcceso('#error=access_denied&error_code=otp_expired')).toBe(true);
  });

  it('ignora anclas normales y otros tipos', () => {
    expect(esFragmentoDeAcceso('')).toBe(false);
    expect(esFragmentoDeAcceso('#contenido')).toBe(false);
    expect(esFragmentoDeAcceso('#titulo-listado')).toBe(false);
    expect(esFragmentoDeAcceso(`#access_token=${JWT}&type=magiclink`)).toBe(false);
  });
});

describe('validarContrasena', () => {
  it(`exige al menos ${CONTRASENA_MIN} caracteres`, () => {
    expect(CONTRASENA_MIN).toBe(12);
    expect(validarContrasena('a'.repeat(11), 'a'.repeat(11))).toMatch(/al menos 12/);
    expect(validarContrasena('a'.repeat(12), 'a'.repeat(12))).toBeNull();
  });

  it('cuenta caracteres, no bytes, para el mínimo (tildes y eñes)', () => {
    const clave = 'ñáéíóúñáéíóú';
    expect(validarContrasena(clave, clave)).toBeNull();
  });

  it('rechaza más de 72 bytes (límite de Supabase Auth)', () => {
    expect(validarContrasena('a'.repeat(73), 'a'.repeat(73))).toMatch(/demasiado larga/);
    expect(validarContrasena('a'.repeat(72), 'a'.repeat(72))).toBeNull();
    expect(validarContrasena('ñ'.repeat(37), 'ñ'.repeat(37))).toMatch(/demasiado larga/);
  });

  it('rechaza espacios al principio o al final y exige que coincidan', () => {
    expect(validarContrasena(' frase de prueba larga', ' frase de prueba larga')).toMatch(
      /espacios/,
    );
    expect(validarContrasena('frase de prueba larga', 'frase de prueba larg0')).toMatch(
      /no coinciden/,
    );
  });
});

describe('mensajeErrorAcceso', () => {
  it('traduce los códigos de Supabase Auth', () => {
    expect(mensajeErrorAcceso({ code: 'otp_expired' })).toMatch(/caducado o ya se ha usado/);
    expect(mensajeErrorAcceso({ code: 'weak_password' })).toMatch(/12 caracteres/);
    expect(mensajeErrorAcceso({ code: 'same_password' })).toMatch(/distinta/);
    expect(mensajeErrorAcceso({ code: 'invalid_credentials' })).toBe(
      'Correo o contraseña incorrectos.',
    );
    expect(mensajeErrorAcceso({ code: 'email_not_confirmed' })).toMatch(/todavía no está activada/);
    expect(mensajeErrorAcceso({ code: 'over_email_send_rate_limit' })).toMatch(/demasiadas/);
    expect(mensajeErrorAcceso({ status: 429, message: 'x' })).toMatch(/demasiadas/);
  });

  it('mantiene los mensajes del panel', () => {
    expect(mensajeErrorAcceso({ message: 'Invalid login credentials' })).toBe(
      'Correo o contraseña incorrectos.',
    );
    expect(mensajeErrorAcceso({ message: 'Invalid TOTP code entered' })).toMatch(/código/);
    expect(mensajeErrorAcceso(null)).toBe('Ha ocurrido un error.');
  });
});

it('el mensaje tras pedir el enlace no revela si la cuenta existe', () => {
  expect(MENSAJE_RECUPERACION_ENVIADA).toMatch(/^Si ese correo pertenece/);
});
