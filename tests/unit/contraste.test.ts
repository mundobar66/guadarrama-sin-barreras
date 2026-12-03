import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ratioContraste } from '@/lib/contraste';

/** Lee los tokens de color directamente de globals.css (fuente única de verdad). */
function leerTokens(): Record<string, string> {
  const css = readFileSync(resolve(__dirname, '../../src/app/globals.css'), 'utf8');
  const tokens: Record<string, string> = {};
  for (const [, nombre, valor] of css.matchAll(
    /--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g,
  )) {
    tokens[nombre!] = valor!;
  }
  return tokens;
}

const tokens = leerTokens();
const TEXTO = 4.5; // WCAG 1.4.3 texto normal
const NO_TEXTUAL = 3; // WCAG 1.4.11 componentes y gráficos

/** [primer plano, fondo, mínimo, motivo] */
const pares: [string, string, number, string][] = [
  ['tinta', 'blanco', TEXTO, 'texto general'],
  ['tinta', 'azul-50', TEXTO, 'texto sobre fondo azul claro'],
  ['tinta', 'verde-50', TEXTO, 'texto sobre fondo verde claro'],
  ['tinta-suave', 'blanco', TEXTO, 'texto secundario'],
  ['tinta-suave', 'azul-50', TEXTO, 'texto secundario sobre azul claro'],
  ['azul-700', 'blanco', TEXTO, 'enlaces y botón secundario'],
  ['azul-700', 'azul-50', TEXTO, 'enlaces sobre azul claro'],
  ['azul-900', 'blanco', TEXTO, 'títulos'],
  ['azul-900', 'azul-50', TEXTO, 'navegación activa'],
  ['azul-900', 'verde-50', TEXTO, 'título de portada'],
  ['verde-700', 'blanco', TEXTO, 'lema'],
  ['verde-700', 'verde-50', TEXTO, 'lema en portada'],
  ['blanco', 'azul-700', TEXTO, 'botón primario'],
  ['blanco', 'azul-900', TEXTO, 'pie de página'],
  ['aviso-texto', 'aviso-fondo', TEXTO, 'aviso de desarrollo'],
  ['borde', 'blanco', NO_TEXTUAL, 'bordes de controles'],
  ['borde', 'azul-50', NO_TEXTUAL, 'borde del espacio del mapa'],
  ['verde-500', 'blanco', NO_TEXTUAL, 'elementos decorativos verdes'],
  ['verde-700', 'azul-50', NO_TEXTUAL, 'icono del mapa'],
  ['foco', 'blanco', NO_TEXTUAL, 'indicador de foco'],
  ['foco', 'azul-50', NO_TEXTUAL, 'indicador de foco sobre azul claro'],
  ['foco', 'verde-50', NO_TEXTUAL, 'indicador de foco sobre verde claro'],
  ['foco-oscuro', 'azul-900', NO_TEXTUAL, 'indicador de foco en zona oscura'],
  ['aviso-borde', 'aviso-fondo', NO_TEXTUAL, 'borde del aviso'],
];

describe('tokens de color', () => {
  it('se leen de globals.css', () => {
    expect(Object.keys(tokens).length).toBeGreaterThan(10);
  });

  it.each(pares)('%s sobre %s ≥ %s:1 (%s)', (primerPlano, fondo, minimo) => {
    const a = tokens[primerPlano];
    const b = tokens[fondo];
    expect(a, `falta --color-${primerPlano}`).toBeDefined();
    expect(b, `falta --color-${fondo}`).toBeDefined();
    expect(ratioContraste(a!, b!)).toBeGreaterThanOrEqual(minimo);
  });
});

describe('ratioContraste', () => {
  it('negro sobre blanco es 21:1', () => {
    expect(ratioContraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
  it('acepta notación corta', () => {
    expect(ratioContraste('#fff', '#ffffff')).toBeCloseTo(1, 5);
  });
  it('rechaza colores no válidos', () => {
    expect(() => ratioContraste('azul', '#ffffff')).toThrow();
  });
});
