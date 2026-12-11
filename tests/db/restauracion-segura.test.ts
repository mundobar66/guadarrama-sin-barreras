/** Barreras de restauración sin clave privada ni agente GnuPG: solo PostgreSQL desechable local. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { prepararBd, urlParaBd } from '../../scripts/db/preparar-bd.mjs';

it('restaurar no elimina una base existente y reconstruye el esquema con P-40 en una base nueva', async () => {
  const nombre = 'gsb_restauracion_copia';
  const temporal = mkdtempSync(join(tmpdir(), 'gsb-barrera-restauracion-'));
  const cliente = new pg.Client({ connectionString: urlParaBd(nombre) });
  let creada = false;
  try {
    await prepararBd(nombre, { recrear: false });
    creada = true;
    await cliente.connect();
    await cliente.query('create table public.testigo_restauracion (valor text)');
    await cliente.query("insert into public.testigo_restauracion values ('PRUEBA conservar')");
    const funciones = await cliente.query(
      `select pg_get_functiondef('api.asignar_rol(uuid,text)'::regprocedure) as asignar,
              pg_get_functiondef('api.revocar_rol(uuid)'::regprocedure) as revocar`,
    );
    expect(funciones.rows[0].asignar).toContain('share row exclusive mode');
    expect(funciones.rows[0].revocar).toContain('share row exclusive mode');

    // El modo seguro tampoco borra aunque otra llamada haya creado ya el nombre reservado.
    await expect(prepararBd(nombre, { recrear: false })).rejects.toThrow(/already exists/);
    const destino = join(temporal, 'nuevo');
    const r = spawnSync(
      process.execPath,
      ['scripts/copias/copia-seguridad.mjs', 'restaurar', join(temporal, 'copia'), destino],
      {
        env: { ...process.env, DATABASE_URL: urlParaBd('postgres') },
        encoding: 'utf8',
      },
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/base de restauración ya existe/);
    expect(existsSync(destino)).toBe(false);
    expect((await cliente.query('select valor from public.testigo_restauracion')).rows).toEqual([
      { valor: 'PRUEBA conservar' },
    ]);
  } finally {
    await cliente.end();
    if (creada) {
      const admin = new pg.Client({ connectionString: urlParaBd('postgres') });
      try {
        await admin.connect();
        await admin.query(`drop database ${nombre} with (force)`);
      } finally {
        await admin.end();
      }
    }
    rmSync(temporal, { recursive: true, force: true });
  }
});
