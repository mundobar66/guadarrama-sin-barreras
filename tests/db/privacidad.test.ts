import { describe, expect, it } from 'vitest';
import {
  ANON,
  SERVICIO,
  admin,
  como,
  crearMiembro,
  crearUsuario,
  enTransaccion,
  moderador,
  publicar,
  registrarIncidencia,
} from './utilidades';

describe('datos de contacto', () => {
  it('nadie los lee directamente; el equipo solo mediante función auditada', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const adm = await crearMiembro(c, 'administrador');
      const inc = await registrarIncidencia(c, { contacto: true });
      for (const quien of [ANON, moderador(mod), moderador(adm)]) {
        const r = await como(c, quien, `select * from gsb.contactos`);
        expect(r.error?.message).toMatch(/permission denied/);
      }
      const r = await como<{ email: string }>(
        c,
        moderador(mod),
        `select * from api.ver_contacto($1)`,
        [inc.incidencia_id],
      );
      expect(r.filas[0]!.email).toBe('contacto.prueba@ejemplo.invalid');
      const audit = await admin<{ usuario_id: string }>(
        c,
        `select usuario_id from gsb.auditoria where accion = 'ver_contacto' and entidad_id = $1`,
        [inc.incidencia_id],
      );
      expect(audit).toEqual([{ usuario_id: mod }]);
    });
  });

  it('limita las consultas masivas de contactos (30 por hora y persona)', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c, { contacto: true });
      for (let i = 0; i < 30; i++) {
        const r = await como(c, moderador(mod), `select * from api.ver_contacto($1)`, [
          inc.incidencia_id,
        ]);
        expect(r.error, `consulta ${i + 1}`).toBeNull();
      }
      const bloqueada = await como(c, moderador(mod), `select * from api.ver_contacto($1)`, [
        inc.incidencia_id,
      ]);
      expect(bloqueada.error?.code).toBe('GS429');
      // El límite es por persona: otro moderador puede seguir trabajando.
      const otro = await crearMiembro(c, 'moderador');
      expect(
        (await como(c, moderador(otro), `select * from api.ver_contacto($1)`, [inc.incidencia_id]))
          .error,
      ).toBeNull();
    });
  });

  it('exige consentimiento para guardar contacto', async () => {
    await enTransaccion(async (c) => {
      const r = await como(
        c,
        SERVICIO,
        `select * from gsb.registrar_incidencia(p_titulo => 'PRUEBA sin consentimiento', p_descripcion => 'PRUEBA descripción sintética',
          p_lat => 40.67, p_lng => -4.09, p_categorias => '{otras}', p_contacto_email => 'a@ejemplo.invalid', p_consentimiento => false)`,
      );
      expect(r.error?.message).toMatch(/consentimiento/);
    });
  });
});

describe('fotografías en cuarentena', () => {
  async function prepararObjetos(c: Parameters<typeof admin>[0]) {
    await admin(
      c,
      `insert into storage.objects (bucket_id, name) values
      ('fotos-cuarentena', 'prueba/pendiente.jpg'), ('fotos-publicas', 'prueba/aprobada.jpg')`,
    );
  }

  it('los buckets tienen la visibilidad correcta', async () => {
    await enTransaccion(async (c) => {
      const filas = await admin(
        c,
        `select id, public from storage.buckets where id like 'fotos-%' order by id`,
      );
      expect(filas).toEqual([
        { id: 'fotos-cuarentena', public: false },
        { id: 'fotos-publicas', public: true },
      ]);
    });
  });

  it('solo el equipo con MFA puede ver la cuarentena', async () => {
    await enTransaccion(async (c) => {
      await prepararObjetos(c);
      const mod = await crearMiembro(c, 'moderador');
      const u = await crearUsuario(c);
      const sql = `select name from storage.objects where bucket_id = 'fotos-cuarentena'`;
      expect((await como(c, ANON, sql)).filas).toHaveLength(0);
      expect((await como(c, moderador(u), sql)).filas).toHaveLength(0);
      expect((await como(c, moderador(mod, 'aal1'), sql)).filas).toHaveLength(0);
      expect((await como(c, moderador(mod), sql)).filas).toHaveLength(1);
    });
  });

  it('nadie de la web puede subir, modificar ni borrar objetos en ningún bucket', async () => {
    await enTransaccion(async (c) => {
      await prepararObjetos(c);
      const mod = await crearMiembro(c, 'administrador');
      for (const quien of [ANON, moderador(mod)]) {
        for (const bucket of ['fotos-cuarentena', 'fotos-publicas']) {
          const ins = await como(
            c,
            quien,
            `insert into storage.objects (bucket_id, name) values ($1, 'prueba/intrusa.jpg')`,
            [bucket],
          );
          expect(ins.error?.message).toMatch(/row-level security/);
        }
        const upd = await como(c, quien, `update storage.objects set name = 'x' returning id`);
        expect(upd.filas).toHaveLength(0);
        const del = await como(c, quien, `delete from storage.objects returning id`);
        expect(del.filas).toHaveLength(0);
      }
    });
  });

  it('la API pública solo muestra fotos aprobadas, por su ruta pública', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      await como(c, SERVICIO, `select gsb.registrar_foto($1, 'cuarentena/pendiente-secreta.jpg')`, [
        inc.incidencia_id,
      ]);
      const r = await como<{ d: { fotos: { ruta: string }[] } }>(
        c,
        ANON,
        `select api.incidencia_publica($1) as d`,
        [inc.codigo_publico],
      );
      const fotos = r.filas[0]!.d.fotos;
      expect(fotos).toHaveLength(1);
      expect(fotos[0]!.ruta).toMatch(/^publicas\//);
      expect(JSON.stringify(r.filas)).not.toContain('pendiente-secreta');
    });
  });

  it('limita a 6 fotografías por tipo y por incidencia', async () => {
    await enTransaccion(async (c) => {
      const inc = await registrarIncidencia(c);
      for (let i = 1; i <= 6; i++) {
        const r = await como(c, SERVICIO, `select gsb.registrar_foto($1, $2)`, [
          inc.incidencia_id,
          `q/${i}.jpg`,
        ]);
        expect(r.error, `foto ${i}`).toBeNull();
      }
      const septima = await como(c, SERVICIO, `select gsb.registrar_foto($1, 'q/7.jpg')`, [
        inc.incidencia_id,
      ]);
      expect(septima.error?.message).toMatch(/máximo de 6/);
      const despues = await como(
        c,
        SERVICIO,
        `select gsb.registrar_foto($1, 'q/d1.jpg', 'despues')`,
        [inc.incidencia_id],
      );
      expect(despues.error).toBeNull();
    });
  });
});

describe('códigos privados de seguimiento', () => {
  it('son de 128 bits, únicos, independientes del código público y solo se guarda su hash', async () => {
    await enTransaccion(async (c) => {
      const incs = [];
      for (let i = 0; i < 25; i++) incs.push(await registrarIncidencia(c));
      const codigos = incs.map((i) => i.codigo_seguimiento);
      expect(new Set(codigos).size).toBe(codigos.length);
      for (const inc of incs) {
        expect(inc.codigo_seguimiento).toMatch(
          /^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}-[0-9A-HJKMNP-TV-Z]{6}$/,
        );
        expect(inc.codigo_seguimiento).not.toContain(inc.codigo_publico.slice(-6));
      }
      // El código en claro no aparece en ninguna columna de texto de la base de datos.
      const [volcado] = await admin<{ t: string }>(
        c,
        `select string_agg(row_to_json(i)::text || row_to_json(h)::text, '') as t
         from gsb.incidencias i join gsb.historial_estados h on h.incidencia_id = i.id`,
      );
      for (const cod of codigos) {
        expect(volcado!.t).not.toContain(cod.replace(/-/g, ''));
        expect(volcado!.t).not.toContain(cod);
      }
      const [hash] = await admin<{ ok: boolean }>(
        c,
        `select codigo_seguimiento_hash = extensions.digest(replace($2, '-', ''), 'sha256') as ok
         from gsb.incidencias where id = $1`,
        [incs[0]!.incidencia_id, incs[0]!.codigo_seguimiento],
      );
      expect(hash!.ok).toBe(true);
    });
  });

  it('el generador produce 2.000 códigos distintos con todo el alfabeto', async () => {
    await enTransaccion(async (c) => {
      const [r] = await admin<{ distintos: number; letras: number }>(
        c,
        `with g as (select gsb.generar_codigo_seguimiento() as cod from generate_series(1, 2000))
         select count(distinct cod)::int as distintos,
                (select count(distinct ch)::int from g, regexp_split_to_table(left(cod, 25), '') ch) as letras
         from g`,
      );
      expect(r).toEqual({ distintos: 2000, letras: 32 });
    });
  });

  it('la consulta acepta el código con o sin guiones, en minúsculas y con O/I/L confundidas', async () => {
    await enTransaccion(async (c) => {
      const inc = await registrarIncidencia(c);
      const variante = inc.codigo_seguimiento.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l');
      const r = await como<{ codigo_publico: string; estado: string; visible_en_el_mapa: boolean }>(
        c,
        ANON,
        `select * from api.consultar_seguimiento($1)`,
        [variante],
      );
      expect(r.filas[0]).toMatchObject({
        codigo_publico: inc.codigo_publico,
        estado: 'pendiente_revision',
        visible_en_el_mapa: false,
      });
    });
  });

  it('el código público no sirve como credencial de seguimiento', async () => {
    await enTransaccion(async (c) => {
      const inc = await registrarIncidencia(c);
      const r = await como(c, ANON, `select * from api.consultar_seguimiento($1)`, [
        inc.codigo_publico,
      ]);
      expect(r.error).toBeNull();
      expect(r.filas).toHaveLength(0);
    });
  });

  it('bloquea la enumeración tras 10 intentos fallidos por cliente', async () => {
    await enTransaccion(async (c) => {
      const inc = await registrarIncidencia(c);
      const atacante = { rol: 'anon' as const, ip: '203.0.113.66' };
      for (let i = 0; i < 10; i++) {
        const r = await como(c, atacante, `select * from api.consultar_seguimiento($1)`, [
          `AAAAA-AAAAA-AAAAA-AAAAA-AAAAA${i}`,
        ]);
        expect(r.filas, `intento ${i + 1}`).toHaveLength(0);
      }
      const bloqueado = await como(c, atacante, `select * from api.consultar_seguimiento($1)`, [
        inc.codigo_seguimiento,
      ]);
      expect(bloqueado.error?.code).toBe('GS429');
      // Otro cliente no se ve afectado.
      const legitimo = await como(
        c,
        { rol: 'anon', ip: '203.0.113.7' },
        `select * from api.consultar_seguimiento($1)`,
        [inc.codigo_seguimiento],
      );
      expect(legitimo.filas).toHaveLength(1);
      // Los intentos se guardan seudonimizados (hash con sal), nunca la IP.
      const [t] = await admin<{ t: string }>(
        c,
        `select string_agg(encode(clave_cliente, 'escape'), '') as t from gsb.intentos_seguimiento`,
      );
      expect(t!.t ?? '').not.toContain('203.0.113.66');
    });
  });
});

describe('límite global de intentos de seguimiento', () => {
  it('frena la enumeración distribuida desde muchas IP (valor configurable)', async () => {
    await enTransaccion(async (c) => {
      await admin(
        c,
        `update gsb.configuracion set valor = '5' where clave = 'seguimiento_max_fallos_globales_minuto'`,
      );
      for (let i = 0; i < 5; i++) {
        const r = await como(
          c,
          { rol: 'anon', ip: `192.0.2.${i + 1}` },
          `select * from api.consultar_seguimiento('X')`,
        );
        expect(r.error, `ip ${i + 1}`).toBeNull();
      }
      const r = await como(
        c,
        { rol: 'anon', ip: '192.0.2.200' },
        `select * from api.consultar_seguimiento('X')`,
      );
      expect(r.error?.code).toBe('GS429');
    });
  });
});

describe('validación de coordenadas', () => {
  it.each([
    [40.672, -4.089, true],
    [40.62, -4.2, true],
    [40.78, -3.98, true],
    [40.416, -3.703, false], // Madrid
    [40.95, -4.12, false], // Segovia
    [40.61, -4.09, false],
    [40.7, -3.97, false],
  ])('(%s, %s) aceptada = %s', async (lat, lng, valida) => {
    await enTransaccion(async (c) => {
      const intento = registrarIncidencia(c, { lat, lng });
      if (valida) await expect(intento).resolves.toBeTruthy();
      else await expect(intento).rejects.toThrow(/fuera del término municipal/);
    });
  });

  it('no se puede mover una incidencia fuera del término', async () => {
    await enTransaccion(async (c) => {
      const inc = await registrarIncidencia(c);
      await c.query('savepoint s');
      await expect(
        c.query(`update gsb.incidencias set lat = 41 where id = $1`, [inc.incidencia_id]),
      ).rejects.toThrow(/fuera del término/);
      await c.query('rollback to savepoint s');
    });
  });
});

describe('conservación de datos (plazos configurables)', () => {
  it('no borra nada mientras VXG no apruebe el plazo; lo aplica cuando se aprueba', async () => {
    await enTransaccion(async (c) => {
      // Plazo sin aprobar (estado real; se fija de forma explícita para que la prueba no dependa de él).
      await admin(
        c,
        `update gsb.configuracion set aprobado_por_vxg = false where clave = 'conservacion_contactos_dias'`,
      );
      const mod = await crearMiembro(c, 'moderador');
      const adm = await crearMiembro(c, 'administrador');
      const inc = await registrarIncidencia(c, { contacto: true });
      await como(
        c,
        moderador(mod),
        `select api.cambiar_estado($1, 'rechazada', 'No procede (prueba)')`,
        [inc.incidencia_id],
      );
      await admin(
        c,
        `update gsb.incidencias set cerrada_en = now() - interval '400 days' where id = $1`,
        [inc.incidencia_id],
      );

      const [pend] = await admin<{ r: Record<string, unknown> }>(
        c,
        `select gsb.purgar_datos_caducados() as r`,
      );
      expect(pend!.r.contactos).toBe('plazo pendiente de aprobación');
      expect(
        await admin(c, `select 1 from gsb.contactos where incidencia_id = $1`, [inc.incidencia_id]),
      ).toHaveLength(1);

      await como(
        c,
        moderador(adm),
        `select api.actualizar_configuracion('conservacion_contactos_dias', '365', true)`,
      );
      const [hecho] = await admin<{ r: Record<string, unknown> }>(
        c,
        `select gsb.purgar_datos_caducados() as r`,
      );
      expect(hecho!.r.contactos).toBe(1);
      expect(
        await admin(c, `select 1 from gsb.contactos where incidencia_id = $1`, [inc.incidencia_id]),
      ).toHaveLength(0);
    });
  });

  it('la purga solo la puede ejecutar el servidor', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      for (const quien of [ANON, moderador(adm)]) {
        const r = await como(c, quien, `select gsb.purgar_datos_caducados()`);
        expect(r.error?.message).toMatch(/permission denied/);
      }
      expect((await como(c, SERVICIO, `select gsb.purgar_datos_caducados()`)).error).toBeNull();
    });
  });
});
