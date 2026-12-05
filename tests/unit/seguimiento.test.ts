import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ACREDITACION_MAX,
  ACREDITACION_MIN,
  DESCRIPCION_ACTUACION_MAX,
  DESCRIPCION_ACTUACION_MIN,
  METODOS_COMPROBACION,
  OBSERVACIONES_MAX,
  RESULTADOS_COMPROBACION,
  TRANSICIONES,
  admiteSolucionada,
  estadosSiguientes,
  hoyEnMadrid,
  mensajeErrorGestion,
  validarActuacion,
  validarComprobacion,
} from '@/lib/gestion/seguimiento';

const INCIDENCIAS = readFileSync('supabase/migrations/20261203100100_incidencias.sql', 'utf8');
const FUNDAMENTOS = readFileSync('supabase/migrations/20261203100000_fundamentos.sql', 'utf8');

describe('máquina de estados', () => {
  it('TRANSICIONES coincide con gsb.transicion_permitida() de la migración', () => {
    const cuerpo = INCIDENCIAS.match(/transicion_permitida\([\s\S]*?in \(([\s\S]*?)\n  \)\n\$\$/);
    const pares = [...(cuerpo?.[1] ?? '').matchAll(/\('([a-z_]+)'[^,]*,\s*'([a-z_]+)'/g)].map(
      (m) => [m[1], m[2]],
    );
    expect(pares.length).toBeGreaterThan(10);
    expect(TRANSICIONES.map((t) => [...t])).toEqual(pares);
    // Ninguna otra migración redefine la función.
    expect(
      readFileSync('supabase/migrations/20261205100000_retirada_y_fotos_pendientes.sql', 'utf8'),
    ).not.toContain('transicion_permitida(\n');
  });

  it('nunca ofrece «solucionada» sin una comprobación «resuelta»', () => {
    for (const e of ['publicada', 'documentada', 'comunicada', 'en_proceso']) {
      expect(estadosSiguientes(e, { comprobacionResuelta: false })).not.toContain('solucionada');
      expect(estadosSiguientes(e, { comprobacionResuelta: true })).toContain('solucionada');
    }
  });

  it('ofrece los avances válidos en orden y no ofrece «duplicada»', () => {
    const sin = { comprobacionResuelta: false };
    expect(estadosSiguientes('publicada', sin)).toEqual([
      'documentada',
      'comunicada',
      'en_proceso',
    ]);
    expect(estadosSiguientes('documentada', sin)).toEqual(['comunicada', 'en_proceso']);
    expect(estadosSiguientes('comunicada', sin)).toEqual(['en_proceso']);
    expect(estadosSiguientes('en_proceso', sin)).toEqual(['comunicada']);
    expect(estadosSiguientes('solucionada', sin)).toEqual(['en_proceso']);
    expect(estadosSiguientes('pendiente_revision', { comprobacionResuelta: true })).toEqual([]);
  });

  it('admiteSolucionada', () => {
    expect(admiteSolucionada('comunicada')).toBe(true);
    expect(admiteSolucionada('solucionada')).toBe(false);
    expect(admiteSolucionada('pendiente_revision')).toBe(false);
  });
});

describe('actuaciones', () => {
  const base = {
    autor: 'vxg',
    descripcion: 'Escrito de prueba',
    fecha: '2026-12-01',
    acreditacion: '',
  };

  it('los límites coinciden con la tabla gsb.actuaciones', () => {
    expect(INCIDENCIAS).toContain(
      `char_length(btrim(descripcion)) between ${DESCRIPCION_ACTUACION_MIN} and ${DESCRIPCION_ACTUACION_MAX}`,
    );
    expect(INCIDENCIAS).toContain(`char_length(acreditacion) <= ${ACREDITACION_MAX}`);
    expect(INCIDENCIAS).toContain(
      `char_length(btrim(coalesce(acreditacion, ''))) >= ${ACREDITACION_MIN}`,
    );
    expect(FUNDAMENTOS).toContain("gsb.autor_actuacion as enum ('vxg', 'ayuntamiento')");
  });

  it('acepta una actuación de VXG sin acreditación', () => {
    expect(validarActuacion(base)).toBeNull();
  });

  it('exige acreditación a las actuaciones del Ayuntamiento', () => {
    expect(validarActuacion({ ...base, autor: 'ayuntamiento' })).toMatch(/referencia verificable/);
    expect(validarActuacion({ ...base, autor: 'ayuntamiento', acreditacion: '  ab ' })).toMatch(
      /referencia verificable/,
    );
    expect(
      validarActuacion({ ...base, autor: 'ayuntamiento', acreditacion: 'Reg. 123' }),
    ).toBeNull();
  });

  it('rechaza autor, descripción o fecha no válidos', () => {
    expect(validarActuacion({ ...base, autor: '' })).toMatch(/quién/);
    expect(validarActuacion({ ...base, descripcion: '  abc  ' })).toMatch(/entre 5 y 2000/);
    expect(validarActuacion({ ...base, fecha: '2026-02-30' })).toMatch(/fecha válida/);
    expect(validarActuacion({ ...base, fecha: '' })).toMatch(/fecha válida/);
    expect(validarActuacion({ ...base, acreditacion: 'x'.repeat(501) })).toMatch(/500/);
  });
});

describe('comprobaciones', () => {
  const hoy = '2026-12-05';
  const base = {
    resultado: 'resuelta',
    metodo: 'visita_presencial',
    fecha: hoy,
    observaciones: '',
    foto: '',
  };

  it('los valores coinciden con los tipos de la base de datos', () => {
    expect(FUNDAMENTOS).toContain(
      `gsb.resultado_comprobacion as enum (${RESULTADOS_COMPROBACION.map((r) => `'${r}'`).join(', ')})`,
    );
    for (const m of METODOS_COMPROBACION) expect(FUNDAMENTOS).toContain(`'${m}'`);
    expect(INCIDENCIAS).toContain(`char_length(observaciones) <= ${OBSERVACIONES_MAX}`);
  });

  it('acepta una comprobación válida', () => {
    expect(validarComprobacion(base, hoy)).toBeNull();
  });

  it('no admite fechas futuras ni fotografía «después» sin foto', () => {
    expect(validarComprobacion({ ...base, fecha: '2026-12-06' }, hoy)).toMatch(/futura/);
    expect(validarComprobacion({ ...base, metodo: 'fotografia_despues' }, hoy)).toMatch(
      /fotografía/,
    );
    expect(
      validarComprobacion({ ...base, metodo: 'fotografia_despues', foto: 'id-foto' }, hoy),
    ).toBeNull();
  });

  it('exige resultado y método conocidos', () => {
    expect(validarComprobacion({ ...base, resultado: '' }, hoy)).toMatch(/resultado/);
    expect(validarComprobacion({ ...base, metodo: 'otro' }, hoy)).toMatch(/comprobado/);
  });
});

describe('utilidades', () => {
  it('hoyEnMadrid usa la zona horaria de Madrid', () => {
    // 23:30 UTC del 31/12 ya es 1 de enero en Madrid (UTC+1).
    expect(hoyEnMadrid(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(hoyEnMadrid(new Date('2026-07-01T21:30:00Z'))).toBe('2026-07-01');
  });

  it('mensajeErrorGestion traduce los errores de la API', () => {
    expect(mensajeErrorGestion({ code: 'GS429' })).toMatch(/límite de consultas/);
    expect(mensajeErrorGestion({ code: '42501' })).toMatch(/no tiene permiso/);
    expect(mensajeErrorGestion({ code: 'P0002', message: 'Incidencia inexistente' })).toMatch(
      /ya no existe/,
    );
    expect(
      mensajeErrorGestion({ message: 'Transición de estado no permitida: publicada → publicada' }),
    ).toMatch(/ya no es posible/);
    expect(
      mensajeErrorGestion({
        code: '23514',
        message:
          'No se puede marcar como solucionada sin una comprobación registrada con resultado "resuelta"',
      }),
    ).toMatch(/^No se puede marcar como solucionada/);
  });

  it('el límite de consultas de contacto sigue configurado en la base de datos', () => {
    expect(FUNDAMENTOS).toMatch(/'contactos_max_consultas_hora', '30'/);
  });
});
