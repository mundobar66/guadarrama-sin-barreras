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

describe('SQL manual 07: P-34 y retirada (GSB-073)', () => {
  const sql07 = readFileSync('supabase/manual/07-p34-y-retirada.sql', 'utf8');
  const migracion = readFileSync(
    'supabase/migrations/20261205100000_retirada_y_fotos_pendientes.sql',
    'utf8',
  );
  const inicio = sql07.indexOf('-- >>> INICIO DE LA MIGRACIÓN\n');
  const fin = sql07.indexOf('-- <<< FIN DE LA MIGRACIÓN');

  it('incluye la migración copiada literalmente', () => {
    expect(inicio).toBeGreaterThan(0);
    expect(sql07.slice(inicio + '-- >>> INICIO DE LA MIGRACIÓN\n'.length, fin)).toBe(migracion);
  });

  it('comprueba la huella del proyecto antes de cualquier cambio y es todo o nada', () => {
    const antes = sql07.slice(0, inicio);
    expect(antes.match(/^begin;$/m)).not.toBeNull();
    expect(antes).toContain("codigo_publico = 'GSB-2026-000001'");
    expect(antes).toContain("current_database() <> 'postgres'");
    expect(sql07.slice(fin)).toMatch(/raise exception 'ABORTADO \(ROLLBACK completo\)/);
    expect(sql07.slice(fin).match(/^commit;$/m)).not.toBeNull();
  });

  it('fuera de la migración no hay GRANT, REVOKE ni cambios de roles o MFA', () => {
    const resto = sql07.slice(0, inicio) + sql07.slice(fin);
    expect(resto).not.toMatch(/^\s*(grant|revoke)\b/im);
    expect(resto).not.toMatch(
      /\b(insert into|update|delete from)\s+(gsb\.miembros_equipo|auth\.)/i,
    );
    expect(sql07).not.toMatch(/update\s+gsb\.incidencias\s+set\s+estado\s*=\s*'publicada'/i);
  });
});
