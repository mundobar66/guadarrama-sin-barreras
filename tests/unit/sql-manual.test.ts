import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sql05 = readFileSync('supabase/manual/05-intervencion-unica.sql', 'utf8');

describe('SQL de intervención única (GSB-047, GSB-048)', () => {
  const verificacion = (n: number) => {
    const inicio = sql05.indexOf(`select ${n}, '`);
    return sql05.slice(inicio, sql05.indexOf('union all', inicio));
  };

  it('no cambia ningún GRANT ni REVOKE (CREATE OR REPLACE conserva la ACL)', () => {
    expect(sql05).not.toMatch(/^\s*(grant|revoke)\b/im);
  });

  it('la verificación 6 exige exclusividad de authenticated en marcar_sin_foto', () => {
    const v6 = verificacion(6);
    expect(v6).toContain("has_function_privilege('authenticated', p.oid, 'execute')");
    expect(v6).toContain("not has_function_privilege('anon', p.oid, 'execute')");
    expect(v6).toContain("not has_function_privilege('service_role', p.oid, 'execute')");
    expect(v6).toContain('a.grantee = 0');
    expect(v6).toContain("= array['authenticated']");
  });

  it.each([8, 10])('la verificación %i exige exclusividad de service_role', (n) => {
    const v = verificacion(n);
    expect(v).toContain("has_function_privilege('service_role', p.oid, 'execute')");
    expect(v).toContain("not has_function_privilege('anon', p.oid, 'execute')");
    expect(v).toContain("not has_function_privilege('authenticated', p.oid, 'execute')");
    expect(v).toContain('a.grantee = 0');
    expect(v).toContain("= array['service_role']");
  });

  it('la reactivación del rol limpia revocado_en y revocado_por, como api.asignar_rol', () => {
    const conflicto = sql05.match(/on conflict \(usuario_id\) do update set([\s\S]*?);/);
    expect(conflicto).not.toBeNull();
    const asignaciones = (conflicto?.[1] ?? '').replace(/\s+/g, ' ').trim();
    expect(asignaciones).toBe(
      'rol = excluded.rol, activo = true, revocado_en = null, revocado_por = null',
    );
  });

  it('la verificación 3 exige que no queden restos de revocación', () => {
    expect(sql05).toMatch(/and activo\s+and revocado_en is null and revocado_por is null/);
  });

  it('no cambia los plazos de conservación ni marca su aprobación', () => {
    expect(sql05).not.toMatch(/update gsb\.configuracion/i);
    expect(sql05).not.toMatch(/aprobado_por_vxg\s*=\s*true/i);
  });
});

describe('SQL manual 07/08/09: P-34 y retirada (GSB-073, GSB-078)', () => {
  const sql07 = readFileSync('supabase/manual/07-p34-y-retirada.sql', 'utf8');
  const sql08 = readFileSync('supabase/manual/08-estado-migracion-07.sql', 'utf8');
  const sql09 = readFileSync('supabase/manual/09-reversion-07.sql', 'utf8');
  const migracion = readFileSync(
    'supabase/migrations/20261205100000_retirada_y_fotos_pendientes.sql',
    'utf8',
  );
  const inicio = sql07.indexOf('-- >>> INICIO DE LA MIGRACIÓN\n');
  const fin = sql07.indexOf('-- <<< FIN DE LA MIGRACIÓN');
  const commit = sql07.indexOf('\ncommit;\n');

  it('los tres archivos están al día con el generador (sin ediciones a mano)', async () => {
    // @ts-expect-error -- módulo JavaScript sin tipos
    const { generar } = await import('../../scripts/sql-manual/generar-07.mjs');
    const esperados = generar() as Record<string, string>;
    expect(esperados['supabase/manual/07-p34-y-retirada.sql']).toBe(sql07);
    expect(esperados['supabase/manual/08-estado-migracion-07.sql']).toBe(sql08);
    expect(esperados['supabase/manual/09-reversion-07.sql']).toBe(sql09);
  });

  it('incluye la migración copiada literalmente', () => {
    expect(inicio).toBeGreaterThan(0);
    expect(sql07.slice(inicio + '-- >>> INICIO DE LA MIGRACIÓN\n'.length, fin)).toBe(migracion);
  });

  it('huella y estado previo antes de cualquier cambio; verificación completa ANTES del COMMIT', () => {
    const antes = sql07.slice(0, inicio);
    expect(antes.match(/^begin;$/m)).not.toBeNull();
    expect(antes).toContain("codigo_publico = 'GSB-2026-000001'");
    expect(antes).toContain("current_database() = 'postgres'");
    expect(antes).toContain('lock table gsb.incidencias');
    expect(antes).toMatch(/el estado previo es %/);
    const verificacion = sql07.slice(fin, commit);
    expect(verificacion).toContain("'aplicar_sql_07'");
    expect(verificacion).toContain("= 'APLICADA'");
    expect(verificacion).toMatch(/raise exception 'ABORTADO \(ROLLBACK completo\)/);
    // Tras el COMMIT solo se lee la tabla temporal ya calculada.
    const tras = sql07
      .slice(commit + '\ncommit;\n'.length)
      .replace(/^--.*$/gm, '')
      .trim();
    expect(tras).toMatch(
      /^select orden, comprobacion,[\s\S]*from gsb_verificacion order by orden;$/,
    );
  });

  it('no afirma que cualquier error implique que no se aplicó nada', () => {
    expect(sql07).not.toMatch(/Si aparece un ERROR, NO se ha aplicado nada/);
    expect(sql07).toContain('RESULTADO INCIERTO');
    expect(sql07).toContain('08-estado-migracion-07.sql');
  });

  it('fuera de la migración no hay GRANT, REVOKE ni cambios de roles o MFA', () => {
    for (const resto of [sql07.slice(0, inicio) + sql07.slice(fin), sql08, sql09]) {
      expect(resto).not.toMatch(/^\s*(grant|revoke|alter default)\b/im);
      expect(resto).not.toMatch(
        /\b(insert into|update|delete from)\s+(gsb\.miembros_equipo|auth\.)/i,
      );
      expect(resto).not.toMatch(/update\s+gsb\.(incidencias|fotos)\b/i);
    }
  });

  it('09 no borra ni modifica filas (solo objetos de la migración) y restaura la función original', () => {
    expect(sql09).not.toMatch(/\b(delete from|truncate|update)\b/i);
    const drops = sql09.match(/^drop [a-z]+ .*;$/gim) ?? [];
    expect(drops.filter((d) => !d.includes('pg_temp.'))).toHaveLength(6);
    expect(drops.filter((d) => d.includes('pg_temp.'))).toEqual([
      'drop table if exists pg_temp.gsb_estado_final, pg_temp.gsb_verificacion;',
    ]);
    const original = readFileSync('supabase/migrations/20261203100100_incidencias.sql', 'utf8');
    const i = original.indexOf('create or replace function gsb.validar_cambio_incidencia()');
    const f = original.indexOf('$$;', original.indexOf('$$', i) + 2) + 3;
    expect(sql09).toContain(original.slice(i, f));
  });

  it('huella de cuerpos: normaliza SOLO CRLF → LF y en todas las comparaciones (GSB-089)', () => {
    const norm = 'md5(replace(p.prosrc, chr(13) || chr(10), chr(10)))';
    for (const [nombre, texto] of Object.entries({ sql07, sql08, sql09 })) {
      expect(texto, nombre).not.toMatch(/md5\(p\.prosrc\)/);
      expect(texto.split(norm).length - 1, nombre).toBe(nombre === 'sql08' ? 2 : 4);
      // Ninguna otra normalización del código de las funciones (espacios, mayúsculas, etc.).
      expect(texto, nombre).not.toMatch(/(lower|trim|regexp_replace)\([^)]*prosrc/);
    }
  });

  it('la lista de políticas esperadas no usa saltos de línea literales (robusta ante CRLF)', () => {
    for (const texto of [sql07, sql08, sql09]) {
      expect(texto).toMatch(/= array_to_string\(array\['objects\|gsb_cuarentena_lectura_equipo/);
      expect(texto).not.toMatch(/= 'objects\|/);
    }
  });
});

describe('SQL manual 10/11/12 de la migración 20261207100000 (GSB-131)', () => {
  const leerSql = (r: string) => readFileSync(r, 'utf8');
  const sql10 = leerSql('supabase/manual/10-conservacion-y-copias.sql');
  const sql11 = leerSql('supabase/manual/11-estado-migracion-10.sql');
  const sql12 = leerSql('supabase/manual/12-reversion-10.sql');
  const migracion = leerSql('supabase/migrations/20261207100000_conservacion_y_copias.sql');
  const inicio = sql10.indexOf('-- >>> INICIO DE LA MIGRACIÓN\n');
  const fin = sql10.indexOf('-- <<< FIN DE LA MIGRACIÓN');
  const commit = sql10.indexOf('\ncommit;\n');

  it('los tres archivos están al día con el generador (sin ediciones a mano)', async () => {
    // @ts-expect-error -- módulo JavaScript sin tipos
    const { generar } = await import('../../scripts/sql-manual/generar-10.mjs');
    const esperados = generar() as Record<string, string>;
    expect(esperados['supabase/manual/10-conservacion-y-copias.sql']).toBe(sql10);
    expect(esperados['supabase/manual/11-estado-migracion-10.sql']).toBe(sql11);
    expect(esperados['supabase/manual/12-reversion-10.sql']).toBe(sql12);
  });

  it('incluye la migración copiada literalmente, dentro de una sola transacción', () => {
    expect(sql10.slice(inicio + '-- >>> INICIO DE LA MIGRACIÓN\n'.length, fin)).toBe(migracion);
    expect(sql10.match(/^begin;$/gm)).toHaveLength(1);
    expect(sql10.match(/^commit;$/gm)).toHaveLength(1);
  });

  it('comprobaciones previas y verificación completa ANTES del COMMIT', () => {
    const antes = sql10.slice(0, inicio);
    expect(antes).toContain("current_database() = 'postgres'");
    expect(antes).toContain('ya está APLICADA; no se repite (aplicación única)');
    expect(antes).toContain('hay plazos de conservación aprobados');
    expect(antes).toContain('gsb-purga-archivos');
    const verificacion = sql10.slice(fin, commit);
    expect(verificacion).toContain("'aplicar_sql_10'");
    expect(verificacion).toContain("'huella_migracion'");
    expect(verificacion).toContain('gsb_copias sin inicio de sesión');
    expect(verificacion).toContain('pg_cron: tareas programadas sin ningún cambio');
    expect(verificacion).toMatch(/raise exception 'ABORTADO \(ROLLBACK completo\)/);
    expect(sql10.slice(commit)).not.toMatch(/\b(insert|update|delete|alter|create|drop)\b/i);
  });

  it('11 es una única consulta de solo lectura', () => {
    // Sin comentarios ni literales de texto (que contienen p. ej. 'create' o '; ').
    const sentencias = sql11
      .replace(/^--.*$/gm, '')
      .replace(/'(?:[^']|'')*'/g, "''")
      .trim();
    expect(sentencias.startsWith('with')).toBe(true);
    expect(sentencias.match(/;\s*$/gm)).toHaveLength(1);
    expect(sentencias).not.toMatch(/\b(insert|update|delete|alter|create|drop|grant|revoke)\b/i);
  });
});

describe('SQL manual 13/14/15 de la migración 20261208100000 (GSB-148)', () => {
  const leerSql = (r: string) => readFileSync(r, 'utf8');
  const sql13 = leerSql('supabase/manual/13-cifrado-en-origen.sql');
  const sql14 = leerSql('supabase/manual/14-estado-migracion-13.sql');
  const sql15 = leerSql('supabase/manual/15-reversion-13.sql');
  const migracion = leerSql('supabase/migrations/20261208100000_copias_cifrado_en_origen.sql');
  const inicio = sql13.indexOf('-- >>> INICIO DE LA MIGRACIÓN\n');
  const fin = sql13.indexOf('-- <<< FIN DE LA MIGRACIÓN');
  const commit = sql13.indexOf('\ncommit;\n');

  it('los tres archivos están al día con el generador (sin ediciones a mano)', async () => {
    // @ts-expect-error -- módulo JavaScript sin tipos
    const { generar } = await import('../../scripts/sql-manual/generar-13.mjs');
    const esperados = generar() as Record<string, string>;
    expect(esperados['supabase/manual/13-cifrado-en-origen.sql']).toBe(sql13);
    expect(esperados['supabase/manual/14-estado-migracion-13.sql']).toBe(sql14);
    expect(esperados['supabase/manual/15-reversion-13.sql']).toBe(sql15);
  });

  it('incluye la migración copiada literalmente, dentro de una sola transacción', () => {
    expect(sql13.slice(inicio + '-- >>> INICIO DE LA MIGRACIÓN\n'.length, fin)).toBe(migracion);
    for (const texto of [sql13, sql15]) {
      expect(texto.match(/^begin;$/gm)).toHaveLength(1);
      expect(texto.match(/^commit;$/gm)).toHaveLength(1);
    }
  });

  it('requisitos previos y verificación completa ANTES del COMMIT', () => {
    const antes = sql13.slice(0, inicio);
    expect(antes).toContain("current_database() = 'postgres'");
    expect(antes).toContain('ya está APLICADA; no se repite (aplicación única)');
    expect(antes).toContain('ejecutar antes 10-conservacion-y-copias.sql');
    expect(antes).toContain('gsb_copias tiene inicio de sesión (sistema anterior');
    expect(antes).toContain('extensions.pgp_pub_encrypt_bytea(bytea,bytea,text)');
    const verificacion = sql13.slice(fin, commit);
    expect(verificacion).toContain("'aplicar_sql_13'");
    expect(verificacion).toContain("'huella_migracion'");
    expect(verificacion).toContain('APLICADA + CIFRADO EN ORIGEN (20261208100000)');
    expect(verificacion).toContain('clave pública sin establecer');
    expect(verificacion).toContain('pg_cron: tareas programadas sin ningún cambio');
    expect(verificacion).toMatch(/raise exception 'ABORTADO \(ROLLBACK completo\)/);
    expect(sql13.slice(commit)).not.toMatch(/\b(insert|update|delete|alter|create|drop)\b/i);
  });

  it('15 quita el inicio de sesión de gsb_copias ANTES de devolverle la lectura de SQL 10', () => {
    const nologin = sql15.indexOf('alter role gsb_copias with nologin password null;');
    const lectura = sql15.indexOf('grant select on all tables in schema gsb to gsb_copias;');
    expect(nologin).toBeGreaterThan(0);
    expect(lectura).toBeGreaterThan(nologin);
  });

  it('14 y 16 son una única consulta de solo lectura (14 con la 11 completa dentro)', () => {
    const sql16 = leerSql('supabase/manual/16-consistencia-fotos-copias.sql');
    expect(
      sql16
        .replace(/^--.*$/gm, '')
        .trim()
        .startsWith('with'),
    ).toBe(true);
    expect(sql16.replace(/'(?:[^']|'')*'/g, "''")).not.toMatch(
      /\b(insert|update|delete|alter|create|drop|grant|revoke)\b/i,
    );
    const sentencias = sql14
      .replace(/^--.*$/gm, '')
      .replace(/'(?:[^']|'')*'/g, "''")
      .trim();
    expect(sentencias.startsWith('with')).toBe(true);
    expect(sentencias.match(/;\s*$/gm)).toHaveLength(1);
    expect(sentencias).not.toMatch(/\b(insert|update|delete|alter|create|drop|grant|revoke)\b/i);
  });
});
