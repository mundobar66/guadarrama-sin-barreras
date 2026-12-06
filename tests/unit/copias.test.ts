import { describe, expect, it } from 'vitest';
import {
  FORMATO,
  comprobarManifiesto,
  diferencias,
  inspeccionarPgp,
  nombreFoto,
  nombreParte,
  rutaSegura,
  sanear,
  validarCopia,
  // @ts-expect-error -- módulo JavaScript sin tipos
} from '../../scripts/copias/analizar.mjs';
import { readFileSync } from 'node:fs';

/** Mensaje OpenPGP sintético: PKESK v3 (formato nuevo) seguido de un paquete SEIPD (etiqueta 18). */
function mensaje({ claveId = '00B21420FADD1F6C', algoritmo = 1, segunda = 18, version = 3 } = {}) {
  const pkesk = [
    version,
    ...Buffer.from(claveId, 'hex'),
    algoritmo,
    0x10,
    0x00,
    ...Array(32).fill(7),
  ];
  const datos = [1, ...Array(40).fill(9)];
  return new Uint8Array([0xc1, pkesk.length, ...pkesk, 0xc0 | segunda, datos.length, ...datos]);
}
const ID_A = 'a'.repeat(64);
const ID_B = 'b'.repeat(64);
const MANIFIESTO = {
  formato: FORMATO,
  claveId: '00B21420FADD1F6C',
  tablas: {
    'gsb.incidencias': { filas: 3, partes: 2 },
    'gsb.fotos': { filas: 1, partes: 1 },
    'gsb.auditoria': { filas: 0, partes: 1 },
  },
  fotos: { 'fotos-cuarentena': [ID_A], 'fotos-publicas': [ID_B] },
  completa: true,
};
const ARCHIVOS = [
  'manifiesto.json',
  nombreParte('gsb.incidencias', 0),
  nombreParte('gsb.incidencias', 1),
  nombreParte('gsb.fotos', 0),
  nombreParte('gsb.auditoria', 0),
  nombreFoto('fotos-cuarentena', ID_A),
  nombreFoto('fotos-publicas', ID_B),
];

describe('copias cifradas en origen: análisis sin clave privada (GSB-139)', () => {
  it('lee el destinatario de un mensaje OpenPGP: PKESK RSA seguido de datos con integridad', () => {
    expect(inspeccionarPgp(mensaje())).toEqual({ claveId: '00B21420FADD1F6C', algoritmo: 1 });
    // Formato antiguo de cabecera (longitud de 1 byte).
    const nuevo = mensaje();
    const antiguo = new Uint8Array([0x84, ...nuevo.slice(1)]);
    expect(inspeccionarPgp(antiguo).claveId).toBe('00B21420FADD1F6C');
  });

  it('rechaza lo que no es un mensaje cifrado para RSA con integridad', () => {
    expect(() => inspeccionarPgp(new TextEncoder().encode('{"titulo": "PRUEBA"}'))).toThrow(
      /no es un mensaje/,
    );
    expect(() => inspeccionarPgp(new Uint8Array([0xc3, 2, 4, 9]))).toThrow(/clave pública/); // simétrico
    expect(() => inspeccionarPgp(mensaje({ algoritmo: 18 }))).toThrow(/no RSA/); // curva elíptica
    expect(() => inspeccionarPgp(mensaje({ segunda: 9 }))).toThrow(/integridad/); // sin MDC
    expect(() => inspeccionarPgp(mensaje({ version: 6 }))).toThrow(/no admitido/);
    expect(() => inspeccionarPgp(mensaje().slice(0, 50))).toThrow(/truncado/);
    expect(() => inspeccionarPgp(new Uint8Array([...mensaje(), 0]))).toThrow(/de más/);
  });

  it('valida que la copia está completa: todas las partes y fotos, nada de más', () => {
    expect(validarCopia(MANIFIESTO, ARCHIVOS)).toEqual([]);
    expect(
      validarCopia(
        MANIFIESTO,
        ARCHIVOS.filter((a) => !a.includes('incidencias.0001')),
      ),
    ).toEqual(['falta datos/gsb.incidencias.0001.pgp']);
    expect(
      validarCopia(
        MANIFIESTO,
        ARCHIVOS.filter((a) => !a.includes(ID_B)),
      ),
    ).toEqual([`falta fotos/fotos-publicas/${ID_B}.pgp`]);
    expect(validarCopia(MANIFIESTO, [...ARCHIVOS, 'fotos/fotos-publicas/x.jpg'])).toEqual([
      'sobra fotos/fotos-publicas/x.jpg',
    ]);
    expect(validarCopia({ ...MANIFIESTO, completa: false }, ARCHIVOS)).toEqual([
      'la copia no está marcada como completa',
    ]);
    const sinFotos = { ...MANIFIESTO.tablas } as Record<string, unknown>;
    delete sinFotos['gsb.fotos'];
    expect(validarCopia({ ...MANIFIESTO, tablas: sinFotos }, ARCHIVOS)).toContain(
      'falta la tabla gsb.fotos',
    );
    expect(validarCopia({ ...MANIFIESTO, formato: 'gsb-copia-2' }, ARCHIVOS)).toEqual([
      'formato desconocido: gsb-copia-2',
    ]);
    expect(
      validarCopia(
        { ...MANIFIESTO, fotos: { ...MANIFIESTO.fotos, 'fotos-publicas': ['../x'] } },
        ARCHIVOS,
      ),
    ).toContain('huella de foto no válida en fotos-publicas');
  });

  it('rechaza rutas peligrosas al restaurar las fotos', () => {
    expect(rutaSegura('inc1/a.jpg')).toBe('inc1/a.jpg');
    for (const r of ['../x.jpg', '/etc/passwd', 'a/../../b', 'a b.jpg', 'a\\b'])
      expect(() => rutaSegura(r), r).toThrow(/no válida/);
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

describe('copias de seguridad: flujo de GitHub Actions (GSB-139)', () => {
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

  it('sin claves S3, sin frase de paso y sin restaurar datos en claro en GitHub', () => {
    expect(yml).not.toMatch(/S3_|FRASE|aws |services:|postgres|docker|gpg/i);
  });

  it('cada secreto solo llega al paso de creación; la verificación no recibe ninguno', () => {
    const conSecreto = yml
      .split('\n      - ')
      .filter((p) => /secrets\.\w+\s*}}/.test(p))
      .map((p) => /name: (.*)/.exec(p)?.[1]);
    expect(conSecreto).toEqual(['Crear la copia cifrada en origen']);
    expect(paso('Comprobar que la copia está configurada')).not.toMatch(/secrets\.\w+\s*}}/);
    expect(yml.slice(0, yml.indexOf('steps:'))).not.toContain('secrets.');
    expect(paso('Verificar la copia (integridad y estructura, sin secretos)')).not.toContain(
      'secrets.',
    );
    // El identificador de la clave es una variable (pública), no un secreto.
    expect(yml).toContain('GSB_COPIA_CLAVE_ID: ${{ vars.GSB_COPIA_CLAVE_ID }}');
  });

  it('npm ci no ve secretos ni ejecuta scripts de instalación; checkout sin credenciales', () => {
    const npm = paso('Instalar dependencias (sin secretos ni scripts)');
    expect(npm).toContain('npm ci --ignore-scripts');
    expect(npm).not.toContain('secrets.');
    expect(yml).toContain('persist-credentials: false');
  });

  it('una copia incompleta se RECHAZA: no se guarda ningún archivo y el flujo termina en ROJO', () => {
    expect(paso('Crear la copia cifrada en origen')).toContain('exit $codigo');
    expect(paso('Guardar la copia cifrada (90 días)')).toContain(
      "steps.verificar.outcome == 'success'",
    );
    expect(paso('Guardar la copia cifrada (90 días)')).not.toContain('always()');
    expect(paso('Copia incompleta')).toContain('exit 1');
    expect(yml).toContain('retention-days: 90');
  });
});
