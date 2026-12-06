import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CATEGORIAS,
  INFO_ESTADOS,
  LIMITES_MUNICIPIO,
  NOMBRES_PERFILES,
} from '@/lib/incidencias/catalogos';
import { ESTADOS_PUBLICOS, PERFILES } from '@/lib/incidencias/tipos';

const sql = (f: string) => readFileSync(resolve(__dirname, '../../supabase/migrations', f), 'utf8');
const fundamentos = sql('20261203100000_fundamentos.sql');
const incidencias = sql('20261203100100_incidencias.sql');

describe('los catálogos de la web coinciden con las migraciones (F1)', () => {
  it('categorías: mismos identificadores, nombres y orden', () => {
    const bloque = incidencias.slice(incidencias.indexOf('insert into gsb.categorias'));
    const filas = [...bloque.matchAll(/\('([a-z-]+)', '([^']+)', (\d+)\)/g)].map(
      ([, slug, nombre]) => ({ slug, nombre }),
    );
    expect(filas).toEqual(CATEGORIAS);
    expect(CATEGORIAS).toHaveLength(15);
  });

  it('estados públicos = gsb.estados_publicos()', () => {
    const m = incidencias.match(/estados_publicos\(\)[\s\S]*?select array\[([^\]]+)\]/);
    const enSql = [...m![1]!.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    expect(enSql).toEqual([...ESTADOS_PUBLICOS]);
    expect(Object.keys(INFO_ESTADOS)).toEqual([...ESTADOS_PUBLICOS]);
  });

  it('perfiles = enum gsb.perfil_accesibilidad', () => {
    const m = fundamentos.match(/create type gsb\.perfil_accesibilidad as enum \(([\s\S]*?)\);/);
    const enSql = [...m![1]!.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    expect(enSql).toEqual([...PERFILES]);
    expect(Object.keys(NOMBRES_PERFILES)).toEqual([...PERFILES]);
  });

  it('límites del mapa = limites_municipio de la configuración', () => {
    const m = fundamentos.match(
      /'\{"lat_min": ([\d.-]+), "lat_max": ([\d.-]+), "lng_min": ([\d.-]+), "lng_max": ([\d.-]+)\}'/,
    );
    expect(m!.slice(1).map(Number)).toEqual([
      LIMITES_MUNICIPIO.latMin,
      LIMITES_MUNICIPIO.latMax,
      LIMITES_MUNICIPIO.lngMin,
      LIMITES_MUNICIPIO.lngMax,
    ]);
  });
});

describe('la Edge Function de recepción usa los mismos catálogos', () => {
  const funcion = readFileSync(
    resolve(__dirname, '../../supabase/functions/enviar-incidencia/index.ts'),
    'utf8',
  );
  const lista = (nombre: string) => {
    const m = funcion.match(new RegExp(`const ${nombre} = new Set\\(\\[([\\s\\S]*?)\\]\\);`));
    return [...m![1]!.matchAll(/'([a-z_-]+)'/g)].map((x) => x[1]);
  };
  it('categorías', () => expect(lista('CATEGORIAS')).toEqual(CATEGORIAS.map((c) => c.slug)));
  it('perfiles', () => expect(lista('PERFILES')).toEqual([...PERFILES]));
});

describe('la información de privacidad coincide con la configuración de la base de datos', () => {
  it('plazos de legal.ts = valores de la BD; aprobados por VXG (VXG-GSB-001) y sin borrado automático', async () => {
    const { datosLegales } = await import('@/config/legal');
    const m =
      sql('20261203100000_fundamentos.sql') + sql('20261207100000_conservacion_y_copias.sql');
    const valor = (clave: string) => Number(new RegExp(`\\('${clave}',\\s*'(\\d+)'`).exec(m)![1]);
    // VXG aprobó los plazos (06/12/2026), pero ninguna migración activa la purga
    // (aprobado_por_vxg sigue en false): la web no puede decir que el borrado está activo.
    expect(datosLegales.plazosAprobadosEn).toBe('6 de diciembre de 2026');
    expect(datosLegales.borradoAutomaticoActivo).toBe(false);
    expect(m.replace(/--.*$/gm, '')).not.toMatch(/aprobado_por_vxg\s*=\s*true/);
    expect(datosLegales.conservacionContactosDias).toBe(valor('conservacion_contactos_dias'));
    expect(datosLegales.conservacionFotosRechazadasDias).toBe(
      valor('conservacion_fotos_rechazadas_dias'),
    );
    expect(datosLegales.conservacionIncidenciasNoPublicadasDias).toBe(
      valor('conservacion_incidencias_no_publicadas_dias'),
    );
    expect(datosLegales.conservacionAuditoriaDias).toBe(valor('conservacion_auditoria_dias'));
  });
});
