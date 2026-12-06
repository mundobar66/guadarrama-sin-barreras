import { describe, expect, it } from 'vitest';
import {
  BASES_JURIDICAS_PROPUESTAS,
  datosLegales,
  legalConfirmado,
  type DatosLegales,
} from '@/config/legal';

describe('datos legales (GSB-106)', () => {
  it('identificación del responsable facilitada por la dirección', () => {
    expect(datosLegales.responsable).toBe('Vecinos por Guadarrama');
    expect(datosLegales.formaJuridica).toBe('Partido político');
    expect(datosLegales.nif).toBe('G88307038');
    expect(datosLegales.domicilio).toContain('28440 Guadarrama');
    expect(datosLegales.correoPrivacidad).toBe('secretariageneralvxg@gmail.com');
  });

  it('apertura (GSB-118): las bases en vigor son exactamente los textos aprobados', () => {
    expect(datosLegales.baseJuridicaGestion).toBe(BASES_JURIDICAS_PROPUESTAS.gestion);
    expect(datosLegales.baseJuridicaAbusos).toBe(BASES_JURIDICAS_PROPUESTAS.abusos);
  });

  it('la recepción solo se abre con responsable, correo y las DOS bases jurídicas', () => {
    const completo: DatosLegales = {
      ...datosLegales,
      baseJuridicaGestion: 'x',
      baseJuridicaAbusos: 'y',
    };
    expect(legalConfirmado(completo)).toBe(true);
    expect(legalConfirmado({ ...completo, baseJuridicaGestion: null })).toBe(false);
    expect(legalConfirmado({ ...completo, baseJuridicaAbusos: '  ' })).toBe(false);
    expect(legalConfirmado({ ...completo, correoPrivacidad: null })).toBe(false);
  });
});

describe('bases jurídicas (GSB-116, en vigor desde la apertura GSB-118)', () => {
  it('los textos citan el artículo 6.1.f, el derecho de oposición y el considerando 49', () => {
    expect(BASES_JURIDICAS_PROPUESTAS.gestion).toMatch(/6\.1\.f/);
    expect(BASES_JURIDICAS_PROPUESTAS.gestion).toMatch(/oponerte/);
    expect(BASES_JURIDICAS_PROPUESTAS.abusos).toMatch(/considerando 49/);
  });

  it('la recepción está abierta en esta versión', () => {
    expect(legalConfirmado()).toBe(true);
  });
});
