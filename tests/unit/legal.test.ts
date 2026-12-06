import { describe, expect, it } from 'vitest';
import { datosLegales, legalConfirmado, type DatosLegales } from '@/config/legal';

describe('datos legales (GSB-106)', () => {
  it('identificación del responsable facilitada por la dirección', () => {
    expect(datosLegales.responsable).toBe('Vecinos por Guadarrama');
    expect(datosLegales.formaJuridica).toBe('Partido político');
    expect(datosLegales.nif).toBe('G88307038');
    expect(datosLegales.domicilio).toContain('28440 Guadarrama');
    expect(datosLegales.correoPrivacidad).toBe('secretariageneralvxg@gmail.com');
  });

  it('las bases jurídicas siguen sin confirmar: no se inventan', () => {
    expect(datosLegales.baseJuridicaGestion).toBeNull();
    expect(datosLegales.baseJuridicaAbusos).toBeNull();
  });

  it('la recepción solo se abre con responsable, correo y las DOS bases jurídicas', () => {
    const completo: DatosLegales = {
      ...datosLegales,
      baseJuridicaGestion: 'x',
      baseJuridicaAbusos: 'y',
    };
    expect(legalConfirmado(completo)).toBe(true);
    expect(legalConfirmado(datosLegales)).toBe(false);
    expect(legalConfirmado({ ...completo, baseJuridicaGestion: null })).toBe(false);
    expect(legalConfirmado({ ...completo, baseJuridicaAbusos: '  ' })).toBe(false);
    expect(legalConfirmado({ ...completo, correoPrivacidad: null })).toBe(false);
  });
});

describe('bases jurídicas propuestas (GSB-116): preparadas, NO en vigor', () => {
  it('los textos citan el artículo 6.1.f y abrirían la recepción si VXG los aprueba', async () => {
    const { BASES_JURIDICAS_PROPUESTAS } = await import('@/config/legal');
    expect(BASES_JURIDICAS_PROPUESTAS.gestion).toMatch(/6\.1\.f/);
    expect(BASES_JURIDICAS_PROPUESTAS.gestion).toMatch(/oponerte/);
    expect(BASES_JURIDICAS_PROPUESTAS.abusos).toMatch(/considerando 49/);
    expect(
      legalConfirmado({
        ...datosLegales,
        baseJuridicaGestion: BASES_JURIDICAS_PROPUESTAS.gestion,
        baseJuridicaAbusos: BASES_JURIDICAS_PROPUESTAS.abusos,
      }),
    ).toBe(true);
  });

  it('la recepción sigue cerrada en esta versión', () => {
    expect(legalConfirmado()).toBe(false);
  });
});
