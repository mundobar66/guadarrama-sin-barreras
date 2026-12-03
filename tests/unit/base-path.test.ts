import { afterEach, describe, expect, it, vi } from 'vitest';

async function cargar(valor: string | undefined) {
  vi.resetModules();
  if (valor === undefined) vi.stubEnv('NEXT_PUBLIC_BASE_PATH', undefined as unknown as string);
  else vi.stubEnv('NEXT_PUBLIC_BASE_PATH', valor);
  return (await import('@/config/base-path')).basePath;
}

afterEach(() => vi.unstubAllEnvs());

describe('basePath', () => {
  it('por defecto apunta al subdirectorio de GitHub Pages', async () => {
    expect(await cargar(undefined)).toBe('/guadarrama-sin-barreras');
  });
  it('vacío para dominio propio', async () => {
    expect(await cargar('')).toBe('');
    expect(await cargar('/')).toBe('');
  });
  it('elimina la barra final', async () => {
    expect(await cargar('/otra/')).toBe('/otra');
  });
});
