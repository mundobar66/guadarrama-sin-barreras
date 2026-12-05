import { describe, expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { contarFilas, diferencias, rutasFotosPublicas } from '../../scripts/copias/analizar.mjs';
import { readFileSync } from 'node:fs';

// SQL sintético con la forma que genera `pg_restore --data-only -f` (sin datos reales).
const SQL = [
  "SELECT pg_catalog.set_config('search_path', '', false);",
  'COPY gsb.incidencias (id, titulo) FROM stdin;',
  'a\tPRUEBA uno',
  'b\tPRUEBA dos',
  '\\.',
  'COPY gsb.fotos (id, estado_moderacion, ruta_publica, texto_alternativo) FROM stdin;',
  'f1\taprobada\tinc1/foto1.jpg\tPRUEBA',
  'f2\trechazada\t\\N\t\\N',
  'f3\tpendiente\t\\N\t\\N',
  '\\.',
  'COPY gsb.auditoria (id) FROM stdin;',
  '\\.',
  '',
].join('\n');

describe('copias de seguridad: análisis del volcado (GSB-106)', () => {
  it('cuenta las filas de cada tabla, también las vacías', () => {
    expect(contarFilas(SQL)).toEqual({
      'gsb.incidencias': 2,
      'gsb.fotos': 3,
      'gsb.auditoria': 0,
    });
  });

  it('detecta un bloque COPY sin terminar', () => {
    expect(() => contarFilas('COPY gsb.x (a) FROM stdin;\n1\n')).toThrow(/sin terminar/);
  });

  it('solo descarga fotos APROBADAS con ruta pública', () => {
    expect(rutasFotosPublicas(SQL)).toEqual(['inc1/foto1.jpg']);
  });

  it('rechaza rutas peligrosas', () => {
    const malo = SQL.replace('inc1/foto1.jpg', 'inc1/../../etc/passwd');
    expect(() => rutasFotosPublicas(malo)).toThrow(/no válida/);
  });

  it('compara recuentos', () => {
    expect(diferencias({ 'gsb.a': 1 }, { 'gsb.a': 1 })).toEqual([]);
    expect(diferencias({ 'gsb.a': 2 }, { 'gsb.a': 1, 'gsb.b': 0 })).toEqual([
      'gsb.a: copia 2, restaurado 1',
    ]);
  });

  it('el flujo programado usa un entorno protegido y no imprime secretos', () => {
    const yml = readFileSync('.github/workflows/copia-seguridad.yml', 'utf8');
    expect(yml).toContain('environment: copias-seguridad');
    expect(yml).toContain('secrets.GSB_COPIA_DB_URL');
    expect(yml).not.toMatch(/echo .*secrets\./);
    expect(yml).not.toMatch(/set -x/);
  });
});
