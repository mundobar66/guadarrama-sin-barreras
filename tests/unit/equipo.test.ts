import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  confirmacionEquipoValida,
  esIdentificadorUsuario,
  mensajeErrorEquipo,
} from '@/lib/gestion/equipo';

const UID = '00000000-0000-4000-8000-00000000a002'; // ficticio

describe('equipo (P-31)', () => {
  it('valida el identificador (UUID)', () => {
    expect(esIdentificadorUsuario(UID)).toBe(true);
    expect(esIdentificadorUsuario(` ${UID.toUpperCase()} `)).toBe(true);
    expect(esIdentificadorUsuario('persona@ejemplo.invalid')).toBe(false);
    expect(esIdentificadorUsuario(UID.slice(1))).toBe(false);
  });
  it('la confirmación exige los 8 primeros caracteres exactos', () => {
    expect(confirmacionEquipoValida(UID, '00000000')).toBe(true);
    expect(confirmacionEquipoValida(UID, '0000000')).toBe(false);
    expect(confirmacionEquipoValida(UID, '')).toBe(false);
    expect(confirmacionEquipoValida('no-uuid', 'no-uuid')).toBe(false);
  });
  it('traduce los errores de la base de datos sin detalles técnicos', () => {
    expect(
      mensajeErrorEquipo({ code: '42501', message: 'No puedes modificar tu propio rol' }),
    ).toMatch(/propio acceso/);
    expect(mensajeErrorEquipo({ code: '23503', message: 'violates foreign key' })).toMatch(
      /No existe ninguna cuenta/,
    );
    expect(
      mensajeErrorEquipo({ code: 'P0002', message: 'El usuario no tiene un rol activo' }),
    ).toMatch(/ningún rol activo/);
    expect(
      mensajeErrorEquipo({
        code: '42501',
        message: 'Se requiere autenticación multifactor (aal2)',
      }),
    ).toMatch(/segundo factor/);
    expect(mensajeErrorEquipo({ code: 'XX000', message: 'detalle interno' })).not.toMatch(
      /interno/,
    );
  });
  it('los mensajes de la base de datos que se reconocen siguen existiendo', () => {
    const sql = readFileSync('supabase/migrations/20261203100300_api.sql', 'utf8');
    expect(sql).toContain('No puedes modificar tu propio rol');
    expect(sql).toContain('No puedes revocar tu propio acceso');
    expect(sql).toContain('El usuario no tiene un rol activo');
    const fund = readFileSync('supabase/migrations/20261203100000_fundamentos.sql', 'utf8');
    expect(fund).toContain('Se requiere autenticación multifactor (aal2)');
  });
});
