import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Plantillas de correo de Supabase Auth (GSB-065). Los archivos de supabase/plantillas-correo/
 * son la fuente única: se prueban contra GoTrue en local (scripts/auth-local/) y se copian a mano
 * en el panel de Supabase (docs/configuracion-auth-supabase.md).
 */
const leer = (r: string) => readFileSync(r, 'utf8');
const doc = leer('docs/configuracion-auth-supabase.md');

describe.each([
  ['invitacion.html', 'invite'],
  ['recuperacion.html', 'recovery'],
])('%s', (archivo, tipo) => {
  const html = leer(`supabase/plantillas-correo/${archivo}`);

  it(`enlaza a /gestion/activar/ con token_hash y type=${tipo}`, () => {
    const enlaces = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(enlaces).toEqual([
      `{{ .SiteURL }}gestion/activar/?token_hash={{ .TokenHash }}&type=${tipo}`,
    ]);
  });

  it('no usa ConfirmationURL ni enlaces que consuman el token al abrirlos', () => {
    expect(html).not.toMatch(/ConfirmationURL|\{\{ \.Token \}\}|RedirectTo/);
  });

  it('coincide con el texto publicado en la guía de configuración', () => {
    expect(doc).toContain(html.trimEnd());
  });
});

describe('todas las plantillas de Auth (GSB-219)', () => {
  const archivos = readdirSync('supabase/plantillas-correo').filter((f) => f.endsWith('.html'));

  it('hay diez, en español, con la identidad del proyecto y publicadas en la guía', () => {
    expect(archivos).toHaveLength(10);
    for (const archivo of archivos) {
      const html = leer(`supabase/plantillas-correo/${archivo}`);
      expect(html, archivo).toContain('Guadarrama sin barreras · Vecinos por Guadarrama');
      expect(html, archivo).not.toMatch(/ConfirmationURL|RedirectTo|\b(the|your|click)\b/i);
      expect(doc, archivo).toContain(`Archivo: \`${archivo}\``);
      expect(doc, archivo).toContain(html.trimEnd());
    }
  });

  it('solo invitación y recuperación llevan enlace, y solo reautenticación muestra un código', () => {
    for (const archivo of archivos) {
      const html = leer(`supabase/plantillas-correo/${archivo}`);
      expect(/href=/.test(html), archivo).toBe(
        ['invitacion.html', 'recuperacion.html'].includes(archivo),
      );
      expect(html.includes('{{ .Token }}'), archivo).toBe(archivo === 'reautenticacion.html');
    }
  });
});
