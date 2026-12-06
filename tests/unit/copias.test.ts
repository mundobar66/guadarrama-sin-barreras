import { describe, expect, it } from 'vitest';
import {
  comprobarManifiesto,
  contarFilas,
  diferencias,
  fotosEsperadas,
  fotosQueFaltan,
  rutasFotosPublicas,
  sanear,
  // @ts-expect-error -- módulo JavaScript sin tipos
} from '../../scripts/copias/analizar.mjs';
import { readFileSync } from 'node:fs';

// SQL sintético con la forma que genera `pg_restore --data-only -f` (sin datos reales).
const SQL = [
  "SELECT pg_catalog.set_config('search_path', '', false);",
  'COPY gsb.incidencias (id, titulo) FROM stdin;',
  'a\tPRUEBA uno',
  'b\tPRUEBA dos',
  '\\.',
  'COPY gsb.fotos (id, estado_moderacion, ruta_cuarentena, ruta_publica, texto_alternativo) FROM stdin;',
  'f1\taprobada\tinc1/c1.jpg\tinc1/foto1.jpg\tPRUEBA',
  'f2\trechazada\tinc1/c2.jpg\t\\N\t\\N',
  'f3\tpendiente\tinc2/c3.jpg\t\\N\t\\N',
  '\\.',
  'COPY gsb.auditoria (id) FROM stdin;',
  '\\.',
  '',
].join('\n');

describe('copias de seguridad: análisis del volcado (GSB-106, GSB-124)', () => {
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

  it('espera el original de TODAS las fotos en cuarentena y la copia pública de las aprobadas', () => {
    expect(fotosEsperadas(SQL)).toEqual({
      cuarentena: ['inc1/c1.jpg', 'inc1/c2.jpg', 'inc2/c3.jpg'],
      publicas: ['inc1/foto1.jpg'],
    });
    expect(rutasFotosPublicas(SQL)).toEqual(['inc1/foto1.jpg']);
  });

  it('rechaza rutas peligrosas, también en la cuarentena', () => {
    expect(() => fotosEsperadas(SQL.replace('inc1/foto1.jpg', 'inc1/../../etc/passwd'))).toThrow(
      /no válida/,
    );
    expect(() => fotosEsperadas(SQL.replace('inc2/c3.jpg', '/etc/passwd'))).toThrow(/no válida/);
  });

  it('detecta las fotos que faltan (copia incompleta)', () => {
    expect(fotosQueFaltan(['a.jpg', 'b.jpg'], ['b.jpg', 'sobrante.jpg'])).toEqual(['a.jpg']);
    expect(fotosQueFaltan(['a.jpg'], ['a.jpg'])).toEqual([]);
  });

  it('compara el paquete con su manifiesto: falta, sobra o resumen distinto', () => {
    const esperado = { 'gsb.dump': 'aa', 'fotos/x.jpg': 'bb' };
    expect(comprobarManifiesto(esperado, { ...esperado })).toEqual([]);
    expect(
      comprobarManifiesto(esperado, { 'gsb.dump': 'aa', 'fotos/x.jpg': 'cc', 'otro.txt': 'dd' }),
    ).toEqual(['resumen distinto en fotos/x.jpg', 'sobra otro.txt']);
    expect(comprobarManifiesto(esperado, { 'gsb.dump': 'aa' })).toEqual(['falta fotos/x.jpg']);
  });

  it('compara recuentos', () => {
    expect(diferencias({ 'gsb.a': 1 }, { 'gsb.a': 1 })).toEqual([]);
    expect(diferencias({ 'gsb.a': 2 }, { 'gsb.a': 1, 'gsb.b': 0 })).toEqual([
      'gsb.a: copia 2, restaurado 1',
    ]);
  });

  it('limpia los errores: sin filas, valores, correos ni URL; conserva los nombres de objetos', () => {
    const error = [
      'pg_restore: error: COPY failed for table "contactos": ERROR:  duplicate key value violates unique constraint "contactos_pkey"',
      'DETAIL:  Key (email)=(persona@ejemplo.invalid) already exists.',
      'CONTEXT:  COPY contactos, line 1: "11111111\tNombre Apellido\tpersona@ejemplo.invalid"',
      "psql: error: connection to postgresql://u:clave@host/db failed: invalid input 'Nombre Apellido'",
      'ERROR:  invalid input syntax for type uuid: "no-es-un-uuid"',
    ].join('\n');
    const limpio = sanear(error);
    expect(limpio).toContain('"contactos_pkey"');
    expect(limpio).toContain('"contactos"');
    for (const prohibido of ['persona@', 'Nombre Apellido', 'clave@', 'no-es-un-uuid', '11111111'])
      expect(limpio).not.toContain(prohibido);
  });
});

describe('copias de seguridad: flujo de GitHub Actions (GSB-124)', () => {
  const yml = readFileSync('.github/workflows/copia-seguridad.yml', 'utf8');
  /** Texto de un paso, desde su `- name:` hasta el siguiente paso. */
  const paso = (nombre: string) => {
    const i = yml.indexOf(`- name: ${nombre}`);
    expect(i, nombre).toBeGreaterThan(-1);
    const j = yml.indexOf('\n      - ', i + 1);
    return yml.slice(i, j < 0 ? undefined : j);
  };

  it('usa el entorno protegido y no imprime secretos', () => {
    expect(yml).toContain('environment: copias-seguridad');
    expect(yml).not.toMatch(/echo .*secrets\./);
    expect(yml).not.toMatch(/set -x/);
  });

  it('los secretos solo llegan a los pasos que los necesitan', () => {
    const conSecreto = yml
      .split('\n      - ')
      .filter((p) => /secrets\.GSB_COPIA_(DB_URL|FRASE|S3_ID|S3_CLAVE)\s*}}/.test(p))
      .map((p) => /name: (.*)/.exec(p)?.[1]);
    expect(conSecreto).toEqual([
      'Crear la copia cifrada',
      'Verificar la copia (descifrar y restaurar)',
    ]);
    // La comprobación inicial solo recibe si existen, no su valor.
    expect(paso('Comprobar que la copia está configurada')).not.toMatch(/secrets\.\w+\s*}}/);
    // Nada a nivel de trabajo.
    expect(yml.slice(0, yml.indexOf('steps:'))).not.toContain('secrets.');
    // El paso de verificación solo recibe la frase.
    expect(paso('Verificar la copia (descifrar y restaurar)')).not.toMatch(/DB_URL|S3_/);
  });

  it('npm ci no ve secretos ni ejecuta scripts de instalación; checkout sin credenciales', () => {
    const npm = paso('Instalar dependencias (sin secretos ni scripts)');
    expect(npm).toContain('npm ci --ignore-scripts');
    expect(npm).not.toContain('secrets.');
    expect(yml).toContain('persist-credentials: false');
  });

  it('una copia incompleta conserva el archivo cifrado, pero el flujo termina en ROJO', () => {
    expect(yml).toMatch(/codigo.*2/);
    expect(paso('Copia incompleta')).toContain('exit 1');
    expect(yml).toContain('*.tar.gpg.sha256');
  });
});
