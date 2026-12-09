import { afterEach, describe, expect, it, vi } from 'vitest';

/** P-31/P-40: la sección «Equipo» no se publica salvo con la variable explícita. */
describe('interruptor de la sección «Equipo»', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const cargar = async () => (await import('@/config/gestion')).equipoActivado;

  it('está apagado sin la variable (web publicada por defecto)', async () => {
    vi.stubEnv('NEXT_PUBLIC_GSB_EQUIPO', undefined);
    expect(await cargar()).toBe(false);
  });

  it('solo se enciende con el valor exacto «activado»', async () => {
    for (const valor of ['', '1', 'true', 'ACTIVADO', 'activado ']) {
      vi.resetModules();
      vi.stubEnv('NEXT_PUBLIC_GSB_EQUIPO', valor);
      expect(await cargar(), valor).toBe(false);
    }
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_GSB_EQUIPO', 'activado');
    expect(await cargar()).toBe(true);
  });
});
