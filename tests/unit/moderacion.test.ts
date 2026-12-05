import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ESTADOS_PUBLICOS,
  MOTIVO_RETIRADA_MIN,
  codigoConfirmado,
  esFuncionInexistente,
  nombreEstado,
  rutasPublicas,
} from '@/lib/gestion/moderacion';

describe('codigoConfirmado (P-30)', () => {
  it('exige el código exacto, sin distinguir mayúsculas ni espacios en los extremos', () => {
    expect(codigoConfirmado('GSB-2026-000007', 'GSB-2026-000007')).toBe(true);
    expect(codigoConfirmado('  gsb-2026-000007 ', 'GSB-2026-000007')).toBe(true);
    expect(codigoConfirmado('GSB-2026-000008', 'GSB-2026-000007')).toBe(false);
    expect(codigoConfirmado('GSB-2026-00000', 'GSB-2026-000007')).toBe(false);
    expect(codigoConfirmado('', 'GSB-2026-000007')).toBe(false);
    expect(codigoConfirmado('', '')).toBe(false);
  });
});

describe('estados y límites', () => {
  it('los estados públicos coinciden con gsb.estados_publicos() de la base de datos', () => {
    const sql = readFileSync('supabase/migrations/20261203100100_incidencias.sql', 'utf8');
    const m = sql.match(/estados_publicos\(\)[\s\S]*?array\[([^\]]+)\]/);
    const enSql = [...(m?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    expect([...ESTADOS_PUBLICOS]).toEqual(enSql);
  });

  it('el motivo mínimo coincide con api.retirar_publicacion', () => {
    const sql = readFileSync(
      'supabase/migrations/20261205100000_retirada_y_fotos_pendientes.sql',
      'utf8',
    );
    expect(sql).toContain(`char_length(v_motivo) < ${MOTIVO_RETIRADA_MIN}`);
  });

  it('nombres legibles de los estados', () => {
    expect(nombreEstado('en_proceso')).toBe('en proceso');
    expect(nombreEstado('desconocido')).toBe('desconocido');
  });
});

describe('utilidades', () => {
  it('rutasPublicas devuelve solo las fotos aprobadas', () => {
    expect(
      rutasPublicas([
        { estado_moderacion: 'aprobada', ruta_cuarentena: 'a/1.jpg' },
        { estado_moderacion: 'pendiente', ruta_cuarentena: 'a/2.jpg' },
        { estado_moderacion: 'rechazada', ruta_cuarentena: 'a/3.jpg' },
      ]),
    ).toEqual(['a/1.jpg']);
  });

  it('esFuncionInexistente reconoce una migración sin aplicar', () => {
    expect(esFuncionInexistente({ code: 'PGRST202' })).toBe(true);
    expect(esFuncionInexistente({ code: '42883' })).toBe(true);
    expect(esFuncionInexistente({ message: 'Could not find the function api.x' })).toBe(true);
    expect(esFuncionInexistente({ code: '42501' })).toBe(false);
    expect(esFuncionInexistente(null)).toBe(false);
  });
});
