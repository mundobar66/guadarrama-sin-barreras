import { describe, expect, it } from 'vitest';
import { validarIncidencia } from '@/lib/incidencias/api';
import {
  FILTROS_VACIOS,
  filtrarIncidencias,
  filtrosAUrl,
  filtrosDesdeUrl,
  textoResultados,
} from '@/lib/incidencias/filtros';
import type { IncidenciaPublica } from '@/lib/incidencias/tipos';
import { listaPrueba } from '../datos-prueba/incidencias';

const lista = listaPrueba(30).map(validarIncidencia) as IncidenciaPublica[];

describe('filtros', () => {
  it('sin filtros devuelve todas', () => {
    expect(filtrarIncidencias(lista, FILTROS_VACIOS)).toHaveLength(30);
  });
  it('combina categoría, estado y perfil', () => {
    const r = filtrarIncidencias(lista, {
      categoria: 'barreras-visuales',
      estado: 'publicada',
      perfil: '',
    });
    expect(r.length).toBeGreaterThan(0);
    expect(
      r.every((i) => i.categorias.includes('barreras-visuales') && i.estado === 'publicada'),
    ).toBe(true);
    const p = filtrarIncidencias(lista, { ...FILTROS_VACIOS, perfil: 'discapacidad_visual' });
    expect(p.every((i) => i.perfiles.includes('discapacidad_visual'))).toBe(true);
  });
  it('una incidencia con varias categorías aparece en cada una sin duplicarse', () => {
    const a = filtrarIncidencias(lista, { ...FILTROS_VACIOS, categoria: 'barreras-visuales' });
    const b = filtrarIncidencias(lista, {
      ...FILTROS_VACIOS,
      categoria: 'senalizacion-iluminacion',
    });
    expect(a.map((i) => i.codigo)).toEqual(b.map((i) => i.codigo));
    expect(new Set(a.map((i) => i.codigo)).size).toBe(a.length);
  });
});

describe('filtros en la URL', () => {
  it('ida y vuelta', () => {
    const f = {
      categoria: 'vados-rebajes',
      estado: 'en_proceso',
      perfil: 'carritos_infantiles',
    } as const;
    expect(filtrosDesdeUrl(new URLSearchParams(filtrosAUrl(f)))).toEqual(f);
  });
  it('ignora valores desconocidos o manipulados', () => {
    expect(
      filtrosDesdeUrl(new URLSearchParams('categoria=<script>&estado=pendiente_revision&perfil=x')),
    ).toEqual(FILTROS_VACIOS);
  });
  it('sin filtros no añade parámetros', () => {
    expect(filtrosAUrl(FILTROS_VACIOS)).toBe('');
  });
});

describe('recuento de resultados', () => {
  it.each([
    [0, 0, false, 'Todavía no hay incidencias publicadas.'],
    [1, 1, false, '1 incidencia publicada.'],
    [12, 12, false, '12 incidencias publicadas.'],
    [12, 1, true, '1 de 12 cumple los filtros.'],
    [12, 5, true, '5 de 12 cumplen los filtros.'],
    [12, 0, true, 'Ninguna incidencia cumple los filtros (hay 12 incidencias publicadas).'],
  ])('%i total, %i visibles, filtrado=%s', (t, v, f, esperado) => {
    expect(textoResultados(t, v, f)).toBe(esperado);
  });
});
