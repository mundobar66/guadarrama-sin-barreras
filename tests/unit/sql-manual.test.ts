import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sql05 = readFileSync('supabase/manual/05-intervencion-unica.sql', 'utf8');

describe('SQL de intervención única (GSB-047)', () => {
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
