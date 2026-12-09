/**
 * GSB-182 · Callejero estático: búsqueda (con datos SINTÉTICOS de prueba) e integridad del
 * archivo publicado (`public/datos/callejero.json`, datos oficiales de CartoCiudad).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  analizarConsulta,
  buscar,
  normalizar,
  portalCercano,
  textoDistancia,
  type Callejero,
} from '@/lib/comunicar/callejero';
import { dentroDeGuadarrama } from '@/lib/comunicar/envio';
// @ts-expect-error -- módulo JavaScript sin tipos (script de generación)
import { nombreVisible, puntoCentral } from '../../scripts/callejero/construir.mjs';

/** Callejero de PRUEBA: nombres inventados y marcados, coordenadas dentro del término. */
const PRUEBA: Callejero = {
  version: 1,
  fuente: 'PRUEBA',
  atribucion: 'PRUEBA',
  licencia: 'PRUEBA',
  generado: '2026-01-01',
  vias: [
    [
      'Calle Prueba Álamo',
      'Guadarrama',
      40.67,
      -4.09,
      [
        [1, 40.6701, -4.0901, 'A'],
        [1, 40.6702, -4.0902, 'B'],
        [3, 40.6703, -4.0903],
      ],
    ],
    ['Plaza Prueba Mayor', 'Guadarrama', 40.671, -4.091, [[2, 40.6711, -4.0911]]],
    ['Avenida de la Prueba', 'Los Negrales', 40.68, -4.05, []],
    ['Calle Prueba Fuera', 'Guadarrama', 41.5, -4.09, []],
  ],
};

describe('búsqueda en el callejero', () => {
  it('normaliza tildes, mayúsculas y signos', () => {
    expect(normalizar('  Cañada (LA), nº 3 ')).toBe('canada la n 3');
    expect(normalizar('Álamo')).toBe('alamo');
  });

  it('separa el número de portal y su letra, y entiende abreviaturas', () => {
    expect(analizarConsulta('C/ Álamo 12')).toEqual({
      palabras: ['calle', 'alamo'],
      numero: 12,
      extension: '',
    });
    expect(analizarConsulta('avda prueba 3b')).toMatchObject({ numero: 3, extension: 'b' });
    expect(analizarConsulta('alamo 1 a')).toMatchObject({
      palabras: ['alamo'],
      numero: 1,
      extension: 'a',
    });
    // Un número solo no es un portal (podría ser parte del nombre).
    expect(analizarConsulta('12')).toMatchObject({ numero: null, palabras: ['12'] });
  });

  it('sugiere por prefijos, sin tildes y en cualquier orden', () => {
    expect(buscar(PRUEBA, 'alam').map((s) => s.etiqueta)).toEqual(['Calle Prueba Álamo']);
    expect(buscar(PRUEBA, 'prueba negrales').map((s) => s.etiqueta)).toEqual([
      'Avenida de la Prueba',
    ]);
    expect(buscar(PRUEBA, 'pza mayor')[0]).toMatchObject({ etiqueta: 'Plaza Prueba Mayor' });
    expect(buscar(PRUEBA, 'x')).toEqual([]);
    expect(buscar(PRUEBA, 'inexistente')).toEqual([]);
  });

  it('con número existente devuelve el portal exacto', () => {
    expect(buscar(PRUEBA, 'alamo 3')[0]).toEqual({
      etiqueta: 'Calle Prueba Álamo, 3',
      poblacion: 'Guadarrama',
      lat: 40.6703,
      lng: -4.0903,
      precision: 'portal',
    });
    expect(buscar(PRUEBA, 'alamo 1 b')[0]).toMatchObject({
      etiqueta: 'Calle Prueba Álamo, 1 B',
      lat: 40.6702,
    });
  });

  it('con número inexistente devuelve la calle e indica que el número no figura', () => {
    expect(buscar(PRUEBA, 'alamo 99')[0]).toMatchObject({
      etiqueta: 'Calle Prueba Álamo',
      precision: 'via',
      numeroNoEncontrado: '99',
      lat: 40.67,
    });
  });

  it('nunca sugiere puntos fuera del término municipal', () => {
    expect(buscar(PRUEBA, 'fuera')).toEqual([]);
  });

  it('encuentra el portal más cercano a un punto (o ninguno si está lejos)', () => {
    expect(portalCercano(PRUEBA, 40.67111, -4.09111)?.etiqueta).toBe('Plaza Prueba Mayor, 2');
    expect(portalCercano(PRUEBA, 40.7, -4.0)).toBeNull();
  });
});

describe('generador del callejero', () => {
  it('da formato legible a los nombres oficiales sin cambiarlos', () => {
    expect(nombreVisible('CALLE', 'CACERA (LA)')).toBe('Calle de la Cacera');
    expect(nombreVisible('CARRETERA', 'CORUÑA (DE LA)')).toBe('Carretera de la Coruña');
    expect(nombreVisible('AVENIDA', 'DE LA SIERRA')).toBe('Avenida de la Sierra');
    expect(nombreVisible('CALLE', 'FERNANDO VI')).toBe('Calle Fernando VI');
    expect(nombreVisible('PLAZA', 'MAYOR')).toBe('Plaza Mayor');
  });

  it('el punto central está sobre la vía (mitad del tramo más largo)', () => {
    expect(
      puntoCentral([
        [
          [-4.09, 40.67],
          [-4.08, 40.67],
        ],
        [[-4.0, 40.7]],
      ]),
    ).toEqual([-4.085, 40.67]);
  });
});

describe('integridad del callejero publicado (public/datos/callejero.json)', () => {
  const c = JSON.parse(readFileSync('public/datos/callejero.json', 'utf8')) as Callejero;

  it('declara la fuente oficial y la licencia', () => {
    expect(c.fuente).toMatch(/CartoCiudad/);
    expect(c.atribucion).toMatch(/Instituto Geográfico Nacional/);
    expect(c.licencia).toBe('CC BY 4.0');
  });

  it('todas las vías y portales están dentro del término municipal', () => {
    expect(c.vias.length).toBeGreaterThan(300);
    for (const [nombre, poblacion, lat, lng, portales] of c.vias) {
      expect(nombre.trim(), 'nombre').not.toBe('');
      expect(poblacion.trim(), `población de ${nombre}`).not.toBe('');
      expect(dentroDeGuadarrama(lat, lng), nombre).toBe(true);
      for (const [n, plat, plng] of portales) {
        expect(Number.isInteger(n) && n > 0, `${nombre} ${n}`).toBe(true);
        expect(dentroDeGuadarrama(plat, plng), `${nombre} ${n}`).toBe(true);
      }
    }
  });

  it('no repite portales dentro de una vía', () => {
    for (const [nombre, poblacion, , , portales] of c.vias) {
      const claves = portales.map((p) => `${p[0]}${p[3] ?? ''}`);
      expect(new Set(claves).size, `${nombre} (${poblacion})`).toBe(claves.length);
    }
  });
});

describe('textoDistancia (P-49, GSB-186)', () => {
  it('por debajo de 5 m dice «a menos de 5 m»', () => {
    expect(textoDistancia(0)).toBe('a menos de 5 m');
    expect(textoDistancia(1.2)).toBe('a menos de 5 m');
    expect(textoDistancia(4.99)).toBe('a menos de 5 m');
  });
  it('desde 5 m redondea al metro', () => {
    expect(textoDistancia(5)).toBe('a unos 5 m');
    expect(textoDistancia(37.6)).toBe('a unos 38 m');
  });
});
