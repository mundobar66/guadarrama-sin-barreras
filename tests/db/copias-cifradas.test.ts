/**
 * GSB-139 · Copias de seguridad cifradas EN ORIGEN (migración 20261208100000, propuesta D de
 * GSB-132, P-41) y script scripts/copias/copia-seguridad.mjs de principio a fin.
 *
 * Requiere `gpg`. Las claves OpenPGP se generan aquí, sin frase y solo para la prueba. Todos los
 * datos son sintéticos «PRUEBA». La función exportar-fotos se sustituye por un servidor local que
 * usa las mismas funciones de la base de datos (la función se prueba en tests/unit).
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { prepararBd, urlParaBd } from '../../scripts/db/preparar-bd.mjs';
import {
  ANON,
  SERVICIO,
  admin,
  como,
  crearMiembro,
  enTransaccion,
  fotoAprobada,
  moderador,
  publicar,
  registrarIncidencia,
  type Cliente,
} from './utilidades';

const GNUPGHOME = mkdtempSync(join(tmpdir(), 'gk-')); // ruta corta: GnuPG usa un «socket» aquí
const TRABAJO = mkdtempSync(join(tmpdir(), 'gsb-copias-prueba-'));
const gpg = (args: string[], input?: string) => {
  const r = spawnSync('gpg', ['--batch', '--quiet', ...args], {
    env: { ...process.env, GNUPGHOME },
    input,
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(`gpg ${args[0]}: ${r.stderr}`);
  return r.stdout;
};
const claves = { rsa: '', privada: '', ecc: '', soloFirma: '', id: '' };

function generar(uid: string, algo: string, subclave?: string) {
  gpg(['--passphrase', '', '--quick-gen-key', uid, algo, subclave ? 'sign' : 'default', 'never']);
  const huella = /^fpr:+([0-9A-F]+):/m.exec(gpg(['--with-colons', '--list-keys', uid]))![1]!;
  if (subclave) gpg(['--passphrase', '', '--quick-add-key', huella, subclave, 'encr', 'never']);
  return gpg(['--armor', '--export', uid]);
}

beforeAll(() => {
  claves.rsa = generar('PRUEBA copias GSB <copias.prueba@ejemplo.invalid>', 'rsa4096', 'rsa4096');
  claves.privada = gpg(['--armor', '--export-secret-keys', 'copias.prueba@ejemplo.invalid']);
  claves.id = /^sub:[^:]*:[^:]*:[^:]*:([0-9A-F]{16}):(?:[^:]*:){6}e/m.exec(
    gpg(['--with-colons', '--list-keys', 'copias.prueba@ejemplo.invalid']),
  )![1]!;
  claves.ecc = generar('PRUEBA curva <ecc.prueba@ejemplo.invalid>', 'future-default');
  gpg([
    '--passphrase',
    '',
    '--quick-gen-key',
    'PRUEBA firma <firma.prueba@ejemplo.invalid>',
    'rsa2048',
    'sign',
    'never',
  ]);
  claves.soloFirma = gpg(['--armor', '--export', 'firma.prueba@ejemplo.invalid']);
}, 120_000);

afterAll(() => {
  rmSync(GNUPGHOME, { recursive: true, force: true });
  rmSync(TRABAJO, { recursive: true, force: true });
});

/** Descifra con la clave privada de prueba y exige integridad (GOODMDC). */
function descifrar(datos: Buffer): Buffer {
  const r = spawnSync('gpg', ['--batch', '--status-fd', '2', '--decrypt'], {
    env: { ...process.env, GNUPGHOME },
    input: datos,
    maxBuffer: 1024 * 1024 * 64,
  });
  const estado = r.stderr.toString();
  if (r.status !== 0 || !/GOODMDC/.test(estado)) throw new Error(`gpg: ${estado}`);
  return r.stdout;
}

describe('establecer la clave pública (gsb.establecer_clave_copias)', () => {
  it('solo la administración técnica; rechaza claves privadas, sin subclave de cifrado o de curva elíptica', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      for (const quien of [ANON, SERVICIO, moderador(adm)]) {
        const r = await como(c, quien, `select gsb.establecer_clave_copias($1)`, [claves.rsa]);
        expect(r.error?.message).toMatch(/permission denied/);
      }
      for (const [nombre, clave] of [
        ['privada', claves.privada],
        ['solo firma', claves.soloFirma],
        ['curva elíptica', claves.ecc],
        ['texto', 'no es una clave'],
      ] as const) {
        await c.query('savepoint s');
        await expect(
          c.query(`select gsb.establecer_clave_copias($1)`, [clave]),
          nombre,
        ).rejects.toThrow(/ABORTADO/);
        await c.query('rollback to savepoint s');
      }
      expect(await admin(c, `select * from gsb.copias_clave_publica`)).toEqual([]);

      const [{ id }] = (await admin<{ id: string }>(
        c,
        `select gsb.establecer_clave_copias($1) as id`,
        [claves.rsa],
      )) as [{ id: string }];
      expect(id).toBe(claves.id);
      await admin(c, `select gsb.establecer_clave_copias($1)`, [claves.rsa]);
      expect(await admin(c, `select clave_id from gsb.copias_clave_publica`)).toEqual([
        { clave_id: claves.id },
      ]);
      const auditoria = await admin<{ n: number }>(
        c,
        `select count(*)::int as n from gsb.auditoria
         where accion = 'establecer_clave_copias' and entidad_id = $1`,
        [claves.id],
      );
      expect(auditoria[0]!.n).toBe(2);
    });
  });
});

describe('gsb_copias solo recibe texto cifrado', () => {
  it('GSB-148: la credencial solo se activa con clave pública y sin lectura de tablas (nunca el sistema anterior)', async () => {
    await enTransaccion(async (c) => {
      const activar = `select gsb.activar_credencial_copias() as clave`;
      const login = async () =>
        (
          await admin<{ l: boolean }>(
            c,
            `select rolcanlogin as l from pg_roles where rolname = 'gsb_copias'`,
          )
        )[0]!.l;
      await c.query('savepoint s');
      await expect(c.query(activar)).rejects.toThrow(/falta la clave pública/);
      await c.query('rollback to savepoint s');
      await admin(c, `select gsb.establecer_clave_copias($1)`, [claves.rsa]);
      // Si alguien devolviera la lectura en claro (sistema anterior), no se activa.
      await c.query('savepoint s');
      await c.query('grant select on gsb.contactos to gsb_copias');
      await expect(c.query(activar)).rejects.toThrow(/puede leer 1 tablas en claro/);
      await c.query('rollback to savepoint s');
      expect(await login()).toBe(false);
      const [{ clave }] = (await admin<{ clave: string }>(c, activar)) as [{ clave: string }];
      expect(clave).toMatch(/^[A-Za-z0-9]{40}$/);
      expect(await login()).toBe(true);
    });
  });

  it('no lee ninguna tabla ni vista, ni ejecuta nada más que las tres funciones de exportación', async () => {
    await enTransaccion(async (c) => {
      const tablas = await admin<{ t: string }>(
        c,
        `select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname = 'gsb'
         union all select 'gsb.copias_fotos_esperadas'`,
      );
      expect(tablas.length).toBeGreaterThan(10);
      for (const sql of [
        ...tablas.map(({ t }) => `select * from ${t} limit 1`),
        `select * from auth.users limit 1`,
        `select * from api.servidor_foto_para_copia(repeat('a', 64))`,
        `select api.servidor_cifrar_para_copia('\\x00')`,
        `select gsb.activar_credencial_copias()`,
        `select gsb.establecer_clave_copias('x')`,
        `insert into gsb.auditoria (accion, entidad) values ('x', 'x')`,
      ]) {
        await c.query('savepoint s');
        await c.query('set local role gsb_copias');
        await expect(c.query(sql), sql).rejects.toThrow(/permission denied/);
        await c.query('rollback to savepoint s');
      }
      // Sin privilegios sobre tablas, sin políticas de lectura y sin privilegios por defecto.
      expect(
        await admin(
          c,
          `select table_schema, table_name from information_schema.role_table_grants where grantee = 'gsb_copias'`,
        ),
      ).toEqual([]);
      expect(
        await admin(c, `select policyname from pg_policies where 'gsb_copias' = any (roles)`),
      ).toEqual([]);
      expect(
        await admin(
          c,
          `select 1 from pg_default_acl where array_to_string(defaclacl, ',') like '%gsb_copias%'`,
        ),
      ).toEqual([]);
    });
  });

  it('sin clave pública, exportar falla; con ella, devuelve cada tabla cifrada y descifrable', async () => {
    await enTransaccion(async (c) => {
      await registrarIncidencia(c, { contacto: true });
      await c.query('savepoint s');
      await c.query('set local role gsb_copias');
      await expect(c.query(`select * from gsb.exportar_copia_cifrada()`)).rejects.toThrow(
        /falta la clave pública/,
      );
      await c.query('rollback to savepoint s');

      await admin(c, `select gsb.establecer_clave_copias($1)`, [claves.rsa]);
      const tablas = await admin<{ t: string }>(
        c,
        `select 'gsb.' || tablename as t from pg_tables where schemaname = 'gsb' order by 1`,
      );
      await c.query('savepoint s');
      await c.query('set local role gsb_copias');
      const { rows } = await c.query<{
        tabla: string;
        parte: number;
        filas: number;
        datos: Buffer;
      }>(`select * from gsb.exportar_copia_cifrada(1)`);
      const id = (await c.query(`select gsb.copias_clave_id() as id`)).rows[0].id;
      await c.query('rollback to savepoint s');
      await c.query('reset role');
      expect(id).toBe(claves.id);
      expect([...new Set(rows.map((r) => r.tabla))]).toEqual(tablas.map((t) => t.t));

      // Con una fila por parte: cada parte descifrada es exactamente una fila de la tabla.
      const contactos = rows.filter((r) => r.tabla === 'gsb.contactos');
      const reales = await admin<{ j: string }>(
        c,
        `select to_jsonb(x)::text as j from gsb.contactos x`,
      );
      expect(contactos.length).toBe(reales.length);
      const descifradas = contactos.map((r) => descifrar(r.datos).toString('utf8')).sort();
      expect(descifradas).toEqual(reales.map((r) => r.j).sort());
      // En claro no viaja nada de la fila.
      for (const r of contactos)
        expect(r.datos.toString('latin1')).not.toMatch(/ejemplo\.invalid|PRUEBA/);
    });
  });

  it('servidor (solo service_role): traduce la huella opaca y cifra la foto con la clave pública', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      const inc = await registrarIncidencia(c);
      await fotoAprobada(c, inc.incidencia_id, adm);
      await admin(c, `select gsb.establecer_clave_copias($1)`, [claves.rsa]);
      const esperadas = await admin<{ bucket: string; ruta: string; id: string }>(
        c,
        `select * from gsb.copias_fotos_esperadas order by bucket`,
      );
      expect(esperadas.map((e) => e.bucket)).toEqual(['fotos-cuarentena', 'fotos-publicas']);
      for (const e of esperadas)
        expect(e.id).toBe(createHash('sha256').update(`${e.bucket}/${e.ruta}`).digest('hex'));

      for (const quien of [ANON, moderador(adm)]) {
        const r = await como(c, quien, `select * from api.servidor_foto_para_copia($1)`, [
          esperadas[0]!.id,
        ]);
        expect(r.error?.message).toMatch(/permission denied/);
      }
      const r = await como<{ bucket: string; ruta: string }>(
        c,
        SERVICIO,
        `select * from api.servidor_foto_para_copia($1)`,
        [esperadas[1]!.id],
      );
      expect(r.filas).toEqual([{ bucket: 'fotos-publicas', ruta: esperadas[1]!.ruta }]);
      const nada = await como(c, SERVICIO, `select * from api.servidor_foto_para_copia($1)`, ['x']);
      expect(nada.filas).toEqual([]);

      const foto = randomBytes(300_000);
      const cifrada = await como<{ c: Buffer }>(
        c,
        SERVICIO,
        `select api.servidor_cifrar_para_copia($1) as c`,
        [foto],
      );
      expect(descifrar(cifrada.filas[0]!.c).equals(foto)).toBe(true);
      const grande = await como(c, SERVICIO, `select api.servidor_cifrar_para_copia($1)`, [
        Buffer.alloc(6 * 1024 * 1024 + 1),
      ]);
      expect(grande.error?.message).toMatch(/tamaño/);
    });
  });
});

// -------------------------------------------------------------------------------------------------
// De principio a fin: crear → verificar → restaurar (y casos de rechazo)
// -------------------------------------------------------------------------------------------------
describe('script de copias de principio a fin (base de datos propia, datos «PRUEBA»)', () => {
  const BD = `gsb_copias_e2e_${process.pid}`;
  const CLAVE_FOTOS = 'clave-de-copia-de-prueba-0123456789abcdef';
  const ALMACEN = join(TRABAJO, 'storage');
  let servidor: Server;
  let URL_FOTOS = '';
  let restauracionCreada = false;
  const faltar = new Set<string>();
  const pool = new pg.Pool({ connectionString: urlParaBd(BD), max: 3 });
  const ROL = `copias_e2e_${process.pid}`;
  const urlRol = () => {
    const u = new URL(urlParaBd(BD));
    u.username = ROL;
    u.password = 'prueba-local';
    return u.toString();
  };

  beforeAll(async () => {
    await prepararBd(BD);
    const c = (await pool.connect()) as unknown as Cliente;
    try {
      await c.query('begin');
      const adm = await crearMiembro(c, 'administrador');
      const a = await registrarIncidencia(c, { contacto: true });
      await publicar(c, a.incidencia_id, adm);
      await registrarIncidencia(c, { contacto: true });
      const b = await registrarIncidencia(c);
      await como(c, SERVICIO, `select gsb.registrar_foto($1, $2, 'antes')`, [
        b.incidencia_id,
        `prueba/${b.incidencia_id}/pendiente.jpg`,
      ]);
      await c.query(`select gsb.establecer_clave_copias($1)`, [claves.rsa]);
      await c.query('commit');
      // Credencial realista: un rol con inicio de sesión que solo hereda los permisos de gsb_copias.
      await c.query(`drop role if exists ${ROL}`);
      await c.query(`create role ${ROL} login password 'prueba-local' inherit in role gsb_copias`);
      // «Storage» local con un archivo sintético por foto esperada.
      for (const f of (await c.query(`select bucket, ruta from gsb.copias_fotos_esperadas`)).rows) {
        const ruta = join(ALMACEN, f.bucket, f.ruta);
        mkdirSync(dirname(ruta), { recursive: true });
        writeFileSync(
          ruta,
          Buffer.concat([Buffer.from('PRUEBA foto sintética '), randomBytes(50_000)]),
        );
      }
    } finally {
      c.release();
    }
    // Sustituto local de exportar-fotos: mismas funciones de la base de datos, misma cabecera.
    servidor = createServer(async (req, res) => {
      let cuerpo = '';
      for await (const t of req) cuerpo += t;
      const id = String(JSON.parse(cuerpo || '{}').id ?? '');
      if (req.headers['x-gsb-copia'] !== CLAVE_FOTOS) return res.writeHead(401).end();
      const [f] = (await pool.query(`select * from api.servidor_foto_para_copia($1)`, [id])).rows;
      if (!f || faltar.has(id)) return res.writeHead(404).end();
      const { rows } = await pool.query(`select api.servidor_cifrar_para_copia($1) as c`, [
        readFileSync(join(ALMACEN, f.bucket, f.ruta)),
      ]);
      res.writeHead(200, { 'Content-Type': 'application/pgp-encrypted' }).end(rows[0].c);
    });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    const dir = servidor.address();
    URL_FOTOS = `http://127.0.0.1:${typeof dir === 'object' && dir ? dir.port : 0}/exportar-fotos`;
  }, 180_000);

  afterAll(async () => {
    servidor?.close();
    await pool.query(`drop role if exists ${ROL}`).catch(() => undefined);
    await pool.end();
    if (restauracionCreada) {
      const admin = new pg.Client({ connectionString: urlParaBd('postgres') });
      try {
        await admin.connect();
        await admin.query('drop database gsb_restauracion_copia with (force)');
      } finally {
        await admin.end();
      }
    }
  });

  /** Ejecuta el script sin bloquear (el servidor local de fotos tiene que poder responder). */
  function script(args: string[], env: Record<string, string | undefined> = {}) {
    return new Promise<{ codigo: number; salida: string }>((ok) => {
      const p = spawn('node', ['scripts/copias/copia-seguridad.mjs', ...args], {
        env: {
          ...process.env,
          GNUPGHOME,
          GSB_COPIA_DB_URL: urlRol(),
          GSB_COPIA_FOTOS_URL: URL_FOTOS,
          GSB_COPIA_FOTOS_CLAVE: CLAVE_FOTOS,
          GSB_COPIA_CLAVE_ID: claves.id,
          GSB_COPIA_FILAS_POR_PARTE: '2',
          DATABASE_URL: urlParaBd('postgres'),
          ...env,
        },
      });
      let salida = '';
      p.stdout.on('data', (d) => (salida += d));
      p.stderr.on('data', (d) => (salida += d));
      p.on('close', (codigo) => ok({ codigo: codigo ?? 1, salida }));
    });
  }
  const nuevoDir = () => mkdtempSync(join(TRABAJO, 'copia-'));
  const sinDatosPersonales = (salida: string) => {
    expect(salida).not.toMatch(/ejemplo\.invalid|Persona de prueba|PRUEBA incidencia|prueba\//);
  };

  it('crea una copia completa que GitHub puede verificar sin la clave privada, y se restaura idéntica', async () => {
    const dir = nuevoDir();
    const crear = await script(['crear', dir]);
    expect(crear.salida).toMatch(/Cifrado para la clave/);
    expect(crear.codigo, crear.salida).toBe(0);
    sinDatosPersonales(crear.salida);
    const archivos = readdirSync(dir).sort();
    expect(archivos).toHaveLength(2);
    expect(archivos[0]).toMatch(/^copia-gsb-.*\.tar$/);
    // Ningún dato en claro dentro del archivo.
    expect(readFileSync(join(dir, archivos[0]!)).toString('latin1')).not.toMatch(
      /ejemplo\.invalid|Persona de prueba|PRUEBA/,
    );

    // Verificación SIN clave privada ni base de datos.
    const vacio = mkdtempSync(join(tmpdir(), 'gv-'));
    const verificar = await script(['verificar', dir], { GNUPGHOME: vacio, GSB_COPIA_DB_URL: '' });
    rmSync(vacio, { recursive: true, force: true });
    expect(verificar.codigo, verificar.salida).toBe(0);
    expect(verificar.salida).toMatch(/ÍNTEGRA Y COMPLETA/);

    // Restauración con la clave privada.
    const destino = join(TRABAJO, 'restaurado');
    const restaurar = await script(['restaurar', dir, destino]);
    expect(restaurar.codigo, restaurar.salida).toBe(0);
    restauracionCreada = true;
    sinDatosPersonales(restaurar.salida);

    // Contenido idéntico, tabla a tabla (no solo el número de filas).
    const huella = async (bd: string) => {
      const c = new pg.Client({ connectionString: urlParaBd(bd) });
      await c.connect();
      try {
        const { rows: ts } = await c.query(
          `select tablename as t from pg_tables where schemaname = 'gsb' order by 1`,
        );
        const r: Record<string, string> = {};
        for (const { t } of ts)
          r[t] = (
            await c.query(
              `select count(*) || ':' || coalesce(md5(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text)), '')
               as h from gsb.${pg.escapeIdentifier(t)} x`,
            )
          ).rows[0].h;
        return r;
      } finally {
        await c.end();
      }
    };
    const original = await huella(BD);
    expect(Number(original.contactos!.split(':')[0])).toBe(2);
    expect(Number(original.fotos!.split(':')[0])).toBe(2);
    expect(await huella('gsb_restauracion_copia')).toEqual(original);
    // Una segunda restauración jamás elimina la base ya existente, ni siquiera con otro destino.
    const repetir = await script(['restaurar', dir, join(TRABAJO, 'otro-destino')]);
    expect(repetir.codigo).toBe(1);
    expect(repetir.salida).toMatch(/base de restauración ya existe/);
    expect(await huella('gsb_restauracion_copia')).toEqual(original);
    await expect(prepararBd('gsb_restauracion_copia', { recrear: false })).rejects.toThrow(
      /already exists/,
    );
    expect(await huella('gsb_restauracion_copia')).toEqual(original);

    // Fotos descifradas en su ruta, idénticas a las de «Storage».
    const fotos = readdirSync(join(destino, 'fotos'), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name));
    expect(fotos).toHaveLength(3); // 2 originales en cuarentena + 1 publicada
    for (const f of fotos)
      expect(readFileSync(f).equals(readFileSync(f.replace(join(destino, 'fotos'), ALMACEN)))).toBe(
        true,
      );
  }, 180_000);

  it('detecta cualquier alteración del archivo, también con el .sha256 recalculado', async () => {
    const dir = nuevoDir();
    expect((await script(['crear', dir])).codigo).toBe(0);
    const tar = join(
      dir,
      readdirSync(dir).find((f) => f.endsWith('.tar'))!,
    );
    const original = readFileSync(tar);
    // Un byte del contenido cifrado de un archivo de datos.
    const i = original.indexOf(Buffer.from('datos/gsb.contactos')) + 1024;
    const alterado = Buffer.from(original);
    alterado[i] = alterado[i]! ^ 1;
    writeFileSync(tar, alterado);
    const r1 = await script(['verificar', dir]);
    expect(r1.codigo).toBe(1);
    expect(r1.salida).toMatch(/SHA-256 del archivo no coincide/);
    writeFileSync(
      `${tar}.sha256`,
      `${createHash('sha256').update(alterado).digest('hex')}  x.tar\n`,
    );
    const r2 = await script(['verificar', dir]);
    expect(r2.codigo).toBe(1);
    expect(r2.salida).toMatch(/no coincide con su manifiesto/);
  }, 120_000);

  it('GSB-148: rechaza una credencial que puede leer en claro (sistema anterior), sin generar archivo', async () => {
    const dir = nuevoDir();
    const r = await script(['crear', dir], { GSB_COPIA_DB_URL: urlParaBd(BD) });
    expect(r.codigo).toBe(1);
    expect(r.salida).toMatch(/puede leer datos en claro/);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('rechaza la copia si la base de datos cifra para otra clave (sin generar archivo)', async () => {
    const dir = nuevoDir();
    const r = await script(['crear', dir], { GSB_COPIA_CLAVE_ID: '0123456789ABCDEF' });
    expect(r.codigo).toBe(1);
    expect(r.salida).toMatch(/no para la esperada/);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('una foto que falta RECHAZA la copia: código 2 y ningún archivo', async () => {
    const [f] = (await pool.query(`select id from gsb.copias_fotos_esperadas limit 1`)).rows;
    faltar.add(f.id);
    try {
      const dir = nuevoDir();
      const r = await script(['crear', dir]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toMatch(/INCOMPLETA Y RECHAZADA/);
      expect(readdirSync(dir)).toEqual([]);
    } finally {
      faltar.clear();
    }
    const dir = nuevoDir();
    const sinClave = await script(['crear', dir], { GSB_COPIA_FOTOS_CLAVE: '' });
    expect(sinClave.codigo).toBe(2);
    expect(readdirSync(dir)).toEqual([]);
  }, 120_000);

  it('la verificación rechaza un paquete al que le falta una parte', async () => {
    const dir = nuevoDir();
    expect((await script(['crear', dir])).codigo).toBe(0);
    const tar = join(
      dir,
      readdirSync(dir).find((f) => f.endsWith('.tar'))!,
    );
    const ex = mkdtempSync(join(TRABAJO, 'ex-'));
    spawnSync('tar', ['-C', ex, '-xf', tar]);
    const m = JSON.parse(readFileSync(join(ex, 'manifiesto.json'), 'utf8'));
    const quitar = Object.keys(m.archivos).find((a) => a.startsWith('datos/gsb.contactos'))!;
    rmSync(join(ex, quitar));
    delete m.archivos[quitar];
    writeFileSync(join(ex, 'manifiesto.json'), JSON.stringify(m));
    spawnSync('tar', ['-C', ex, '-cf', tar, '.']);
    writeFileSync(
      `${tar}.sha256`,
      `${createHash('sha256').update(readFileSync(tar)).digest('hex')}  x.tar\n`,
    );
    const r = await script(['verificar', dir]);
    expect(r.codigo).toBe(1);
    expect(r.salida).toMatch(/incompleta o incoherente/);
  }, 120_000);
});
