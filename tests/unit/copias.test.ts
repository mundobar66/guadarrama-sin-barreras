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
// @ts-expect-error -- módulo JavaScript sin tipos
import { decidirActivacion, privacidadDeclaraCopias } from '../../scripts/copias/activacion.mjs';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  validarConexionRestauracion,
  validarDestinoRestauracion,
  validarMigracionesRestauracion,
  // @ts-expect-error -- módulo JavaScript sin tipos
} from '../../scripts/copias/restauracion-segura.mjs';

describe('restauración local sin sobrescrituras', () => {
  it('solo admite conexión explícita loopback a postgres sin parámetros', () => {
    expect(
      validarConexionRestauracion('postgresql://prueba@127.0.0.1:5433/postgres').hostname,
    ).toBe('127.0.0.1');
    expect(validarConexionRestauracion('postgres://prueba@[::1]:5433/postgres').hostname).toBe(
      '[::1]',
    );
    for (const url of [
      undefined,
      '',
      'no-url',
      'postgres://prueba@db.ejemplo.invalid/postgres',
      'postgres://prueba@localhost/postgres',
      'postgres://prueba@postgres/postgres',
      'postgres://prueba@127.0.0.1/gsb_real',
      'postgres://prueba@127.0.0.1/postgres?host=db.ejemplo.invalid',
      'postgres://prueba@127.0.0.1/postgres?options=-csearch_path=gsb',
      'postgres://prueba@127.0.0.1/postgres#fragmento',
      'https://127.0.0.1/postgres',
    ])
      expect(() => validarConexionRestauracion(url)).toThrow(/DATABASE_URL/);
  });

  it('rechaza destino existente, enlace y padre enlazado, conservando el archivo previo', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gsb-destino-prueba-'));
    try {
      const previo = join(dir, 'previo');
      mkdirSync(previo);
      writeFileSync(join(previo, 'conservar'), 'PRUEBA no borrar');
      expect(() => validarDestinoRestauracion(previo)).toThrow(/ya existe/);
      symlinkSync(previo, join(dir, 'enlace'));
      expect(() => validarDestinoRestauracion(join(dir, 'enlace', 'nuevo'))).toThrow(/enlace/);
      symlinkSync(join(dir, 'ausente'), join(dir, 'roto'));
      expect(() => validarDestinoRestauracion(join(dir, 'roto'))).toThrow(/enlace/);
      expect(() => validarDestinoRestauracion(join(dir, 'ausente', 'nuevo'))).toThrow(/padre/);
      expect(validarDestinoRestauracion(join(dir, 'nuevo'))).toBe(join(dir, 'nuevo'));
      expect(readFileSync(join(previo, 'conservar'), 'utf8')).toBe('PRUEBA no borrar');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('requiere exactamente las migraciones anotadas en el manifiesto, incluida P-40', () => {
    const migraciones = [
      '20261208100000_copias_cifradas.sql',
      '20261209100000_serializar_roles.sql',
    ];
    expect(() => validarMigracionesRestauracion([...migraciones], migraciones)).not.toThrow();
    for (const anotadas of [undefined, [], migraciones.slice(0, 1), [...migraciones].reverse()])
      expect(() => validarMigracionesRestauracion(anotadas, migraciones)).toThrow(/migraciones/);
  });
});

/**
 * Mensaje con la FORMA de un cifrado OpenPGP (sin cifrar nada): PKESK v3 con un entero RSA de 4096
 * bits y un paquete SEIPD v1 con bytes aleatorios. Solo sirve para probar la comprobación estructural.
 */
const azar = (n: number) => Array.from(randomBytes(n));
function cabeceraNueva(etiqueta: number, cuerpo: number[]): number[] {
  const n = cuerpo.length;
  const largo =
    n < 192
      ? [n]
      : n < 8384
        ? [((n - 192) >> 8) + 192, (n - 192) & 0xff]
        : [255, n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  return [0xc0 | etiqueta, ...largo, ...cuerpo];
}
function mensaje({
  claveId = '00B21420FADD1F6C',
  algoritmo = 1,
  segunda = 18,
  version = 3,
  bits = 4096,
  versionSeipd = 1,
  cifrado = azar(200),
} = {}) {
  const bytes = Math.ceil(bits / 8);
  const mpi = azar(bytes);
  mpi[0] = (1 << ((bits - 1) % 8)) | (mpi[0]! & ((1 << ((bits - 1) % 8)) - 1));
  const pkesk = [
    version,
    ...Buffer.from(claveId, 'hex'),
    algoritmo,
    bits >> 8,
    bits & 0xff,
    ...mpi,
  ];
  return new Uint8Array([
    ...cabeceraNueva(1, pkesk),
    ...cabeceraNueva(segunda, [versionSeipd, ...cifrado]),
  ]);
}
/** SEIPD con longitudes parciales: tramos de 2^9 bytes y un tramo final. */
function mensajeParcial(tramos: number[], final: number) {
  const base = mensaje();
  const pkeskFin = 3 + 524;
  const datos = azar(tramos.reduce((a, t) => a + t, 0) + final);
  datos[0] = 1;
  const out = [...base.subarray(0, pkeskFin), 0xc0 | 18];
  let k = 0;
  for (const t of tramos) {
    out.push(224 + Math.log2(t), ...datos.slice(k, k + t));
    k += t;
  }
  out.push(
    ...(final < 192 ? [final] : [((final - 192) >> 8) + 192, (final - 192) & 0xff]),
    ...datos.slice(k),
  );
  return new Uint8Array(out);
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
  it('acepta la forma de un mensaje real: PKESK RSA 4096 + SEIPD v1, también con longitudes parciales', () => {
    expect(inspeccionarPgp(mensaje())).toMatchObject({
      claveId: '00B21420FADD1F6C',
      algoritmo: 1,
      bitsRsa: 4096,
    });
    expect(inspeccionarPgp(mensaje({ bits: 4094 })).bitsRsa).toBe(4094);
    expect(inspeccionarPgp(mensajeParcial([512, 1024], 300)).claveId).toBe('00B21420FADD1F6C');
  });

  it('REGRESIÓN GSB-148: rechaza el bloque falso de Work (sin material RSA, SEIPD incorrecto, texto en claro)', () => {
    const pkesk = [3, ...Buffer.from('0123456789ABCDEF', 'hex'), 1, 0x00, 0x08, 0x41];
    const datos = [7, ...Buffer.from('PRUEBA_SIN_CIFRAR')];
    const falso = new Uint8Array([0xc1, pkesk.length, ...pkesk, 0xd2, datos.length, ...datos]);
    expect(() => inspeccionarPgp(falso)).toThrow(/material RSA no válido/);
    // Aunque el material RSA tuviera la forma correcta, la versión SEIPD y el texto en claro se detectan.
    expect(() => inspeccionarPgp(mensaje({ versionSeipd: 7 }))).toThrow(/versión SEIPD/);
    const enClaro = [
      ...Buffer.from('{"titulo": "PRUEBA_SIN_CIFRAR", "descripcion": "texto"}'),
      ...azar(60),
    ];
    expect(() => inspeccionarPgp(mensaje({ cifrado: enClaro }))).toThrow(/texto en claro/);
  });

  it('valida versiones, algoritmo, material RSA y longitudes', () => {
    expect(() => inspeccionarPgp(new TextEncoder().encode('{"titulo": "PRUEBA"}'))).toThrow(
      /no es un mensaje/,
    );
    expect(() => inspeccionarPgp(new Uint8Array([0xc3, 2, 4, 9]))).toThrow(/clave pública/); // simétrico
    expect(() => inspeccionarPgp(mensaje({ version: 6 }))).toThrow(/no admitido/);
    expect(() => inspeccionarPgp(mensaje({ algoritmo: 18 }))).toThrow(/no RSA/); // curva elíptica
    expect(() => inspeccionarPgp(mensaje({ bits: 2048 }))).toThrow(/material RSA no válido/);
    expect(() => inspeccionarPgp(mensaje({ bits: 4097 }))).toThrow(/material RSA no válido/);
    expect(() => inspeccionarPgp(mensaje({ segunda: 9 }))).toThrow(/integridad/); // sin MDC
    expect(() => inspeccionarPgp(mensaje({ cifrado: azar(30) }))).toThrow(/demasiado cortos/);
    // Bits declarados que no cuadran con el primer byte del entero.
    const m = mensaje();
    m[3 + 12] = 0x01;
    expect(() => inspeccionarPgp(m)).toThrow(/longitud en bits incoherente/);
    // Longitud del PKESK que no corresponde al entero.
    const corto = mensaje({ bits: 4096 });
    corto[2] = corto[2]! - 1;
    expect(() => inspeccionarPgp(corto)).toThrow(/incoherente|SEIPD|no es un mensaje/);
  });

  it('rechaza mensajes truncados, con datos de más, con tres paquetes o con tramos parciales inválidos', () => {
    const m = mensaje();
    for (const n of [1, 3, 100, 530, m.length - 1])
      expect(() => inspeccionarPgp(m.slice(0, n)), String(n)).toThrow(/truncado|no es un mensaje/);
    expect(() => inspeccionarPgp(new Uint8Array([...m, 0]))).toThrow(/no es un mensaje|de más/);
    expect(() => inspeccionarPgp(new Uint8Array([...m, ...cabeceraNueva(11, [1, 2, 3])]))).toThrow(
      /de más/,
    );
    expect(() => inspeccionarPgp(mensajeParcial([256], 300))).toThrow(/menos de 512/);
    const p = mensajeParcial([512], 300);
    expect(() => inspeccionarPgp(p.slice(0, p.length - 10))).toThrow(/truncado/);
    expect(() => inspeccionarPgp(new Uint8Array([0x87, ...m.subarray(1)]))).toThrow(
      /indeterminada/,
    );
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
    // Los nombres antiguos solo aparecen en la comprobación que los PROHÍBE.
    const sinComprobacion = yml
      .split('\n')
      .filter((l) => !/ANTIGUOS|sistema anterior|SISTEMA ANTERIOR/i.test(l))
      .join('\n');
    expect(sinComprobacion).not.toMatch(/S3_|FRASE|aws |services:|postgres|docker|gpg/i);
  });

  it('GSB-148: si existen secretos del sistema anterior (frase o S3), se detiene en rojo sin copiar', () => {
    const config = paso('Comprobar que la copia está configurada');
    expect(config).toMatch(/HAY_ANTIGUOS: .*GSB_COPIA_FRASE.*GSB_COPIA_S3_ID.*GSB_COPIA_S3_CLAVE/);
    expect(config).toContain('run: node scripts/copias/activacion.mjs');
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

describe('copias de seguridad: activación expresa (GSB-204)', () => {
  const base = {
    hayAntiguos: false,
    hayBd: false,
    hayFotos: false,
    hayClaveId: false,
    activacion: '',
    privacidadActualizada: false,
    evento: 'schedule',
    referencia: 'refs/heads/main',
  };
  const completa = { ...base, hayBd: true, hayFotos: true, hayClaveId: true };

  it('sin nada configurado: no copia y termina en verde con un aviso (estado actual)', () => {
    const r = decidirActivacion(base);
    expect(r).toMatchObject({ activa: false });
    expect(r.error).toBeUndefined();
    expect(r.aviso).toMatch(/sin activar/);
  });

  it('configuración presente sin GSB_COPIAS = activadas: ROJO, no copia', () => {
    for (const parcial of [{ hayBd: true }, { hayFotos: true }, { hayClaveId: true }, {}]) {
      const e = { ...completa, ...parcial, activacion: 'si' };
      if (!Object.keys(parcial).length) e.activacion = '';
      expect(decidirActivacion(e)).toMatchObject({
        activa: false,
        error: expect.stringMatching(/activación expresa/),
      });
    }
  });

  it('activadas con configuración incompleta o sin Privacidad actualizada: ROJO, no copia', () => {
    expect(
      decidirActivacion({ ...completa, hayFotos: false, activacion: 'activadas' }),
    ).toMatchObject({
      activa: false,
      error: expect.stringMatching(/incompleta/),
    });
    expect(decidirActivacion({ ...completa, activacion: 'activadas' })).toMatchObject({
      activa: false,
      error: expect.stringMatching(/Privacidad/),
    });
  });

  it('secretos del sistema anterior: ROJO aunque todo lo demás esté bien', () => {
    expect(
      decidirActivacion({
        ...completa,
        hayAntiguos: true,
        activacion: 'activadas',
        privacidadActualizada: true,
      }),
    ).toMatchObject({ activa: false, error: expect.stringMatching(/sistema anterior/) });
  });

  it('solo copia con activación expresa, configuración completa y Privacidad actualizada', () => {
    expect(
      decidirActivacion({ ...completa, activacion: 'activadas', privacidadActualizada: true }),
    ).toEqual({ activa: true });
    expect(
      decidirActivacion({ ...completa, activacion: 'ACTIVADAS', privacidadActualizada: true })
        .activa,
    ).toBe(false);
  });

  it('ensayo permite la primera copia manual con todas las condiciones sin activar el calendario', () => {
    const ensayo = {
      ...completa,
      activacion: 'ensayo',
      privacidadActualizada: true,
      evento: 'workflow_dispatch',
    };
    const manual = decidirActivacion(ensayo);
    expect(manual.activa).toBe(true);
    expect(manual.error).toBeUndefined();
    expect(manual.aviso).toMatch(/ENSAYO MANUAL/);
    expect(manual.aviso).toMatch(/automáticas siguen sin activar/);
    expect(manual.aviso).not.toMatch(/Copias ACTIVADAS/);
    expect(decidirActivacion({ ...ensayo, hayBd: false })).toMatchObject({
      activa: false,
      error: expect.stringMatching(/incompleta/),
    });
    expect(decidirActivacion({ ...ensayo, privacidadActualizada: false })).toMatchObject({
      activa: false,
      error: expect.stringMatching(/Privacidad/),
    });
    expect(decidirActivacion({ ...ensayo, hayAntiguos: true })).toMatchObject({
      activa: false,
      error: expect.stringMatching(/sistema anterior/),
    });
  });

  it('schedule nunca copia en modo ensayo, incluso mientras se prepara la configuración', () => {
    for (const configuracion of [base, completa]) {
      const r = decidirActivacion({ ...configuracion, activacion: 'ensayo' });
      expect(r).toMatchObject({
        activa: false,
        aviso: expect.stringMatching(/ensayo manual pendiente de validación/),
      });
      expect(r.error).toBeUndefined();
      expect(r.aviso).toMatch(/calendario deshabilitado/);
      expect(r.aviso).not.toMatch(/Copias ACTIVADAS/);
    }
  });

  it('ningún evento desconocido ni otra referencia habilitan ensayo o copias activadas', () => {
    for (const activacion of ['ensayo', 'activadas']) {
      const e = { ...completa, activacion, privacidadActualizada: true };
      for (const evento of ['', 'push', 'pull_request', 'workflow_run', 'WORKFLOW_DISPATCH'])
        expect(decidirActivacion({ ...e, evento })).toMatchObject({
          activa: false,
          error: expect.stringMatching(/Evento no autorizado/),
        });
      for (const referencia of ['', 'main', 'refs/heads/prueba', 'refs/tags/main'])
        expect(decidirActivacion({ ...e, evento: 'workflow_dispatch', referencia })).toMatchObject({
          activa: false,
          error: expect.stringMatching(/refs\/heads\/main/),
        });
    }
    expect(
      decidirActivacion({
        ...completa,
        activacion: 'activadas',
        privacidadActualizada: true,
        evento: 'workflow_dispatch',
      }),
    ).toEqual({ activa: true });
  });

  it('Privacidad: hoy NO declara copias (copiasCifradasDesde = null en producción)', () => {
    expect(privacidadDeclaraCopias(readFileSync('src/config/legal.ts', 'utf8'))).toBe(false);
    expect(privacidadDeclaraCopias("copiasCifradasDesde: '1 de enero de 2027',")).toBe(true);
    expect(privacidadDeclaraCopias('copiasCifradasDesde: null,')).toBe(false);
    expect(privacidadDeclaraCopias('')).toBe(false);
  });

  it('el flujo comprueba la activación antes de instalar nada y el checkout va sin credenciales', () => {
    const yml = readFileSync('.github/workflows/copia-seguridad.yml', 'utf8');
    const i = yml.indexOf('- name: Comprobar que la copia está configurada');
    expect(yml.indexOf('persist-credentials: false')).toBeLessThan(i);
    expect(yml.indexOf('npm ci')).toBeGreaterThan(i);
    expect(yml).toContain('GSB_COPIAS: ${{ vars.GSB_COPIAS }}');
    expect(yml).toContain('GSB_COPIA_EVENTO: ${{ github.event_name }}');
    expect(yml).toContain('GSB_COPIA_REF: ${{ github.ref }}');
    expect(yml).toContain(
      "if: github.ref == 'refs/heads/main' && (github.event_name == 'workflow_dispatch' || github.event_name == 'schedule')",
    );
    expect(yml).not.toMatch(/checkout@v5\n\s+if:/);
  });
});
