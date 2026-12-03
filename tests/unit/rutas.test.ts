import { describe, expect, it } from 'vitest';
import { esRutaActual, normalizarRuta } from '@/lib/rutas';

describe('rutas', () => {
  it('normaliza la barra final', () => {
    expect(normalizarRuta('/proyecto/')).toBe('/proyecto');
    expect(normalizarRuta('/')).toBe('/');
    expect(normalizarRuta('')).toBe('/');
  });

  it('detecta la página actual con o sin barra final', () => {
    expect(esRutaActual('/proyecto/', '/proyecto')).toBe(true);
    expect(esRutaActual('/', '/')).toBe(true);
    expect(esRutaActual('/', '/proyecto')).toBe(false);
    expect(esRutaActual('/proyecto/', null)).toBe(false);
  });
});
