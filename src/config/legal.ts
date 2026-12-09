/**
 * Datos legales para la información de privacidad.
 *
 * SOLO se rellenan con datos CONFIRMADOS POR VXG (CLAUDE.md: no se inventan datos legales ni
 * se asume la forma jurídica). Mientras falte el responsable, el correo o alguna de las dos bases
 * jurídicas, el formulario de comunicación NO se activa (recepción cerrada) y la página de
 * privacidad lo indica (GSB-106).
 */
export type DatosLegales = {
  /** Denominación del responsable del tratamiento, tal como VXG quiere que aparezca. */
  responsable: string | null;
  /** Forma jurídica, solo si VXG decide indicarla. */
  formaJuridica: string | null;
  /** Correo para ejercer los derechos y para consultas de privacidad. */
  correoPrivacidad: string | null;
  /** Domicilio y NIF: solo si VXG quiere publicarlos. */
  domicilio: string | null;
  nif: string | null;
  /**
   * Base jurídica de la gestión y publicación de incidencias, y de la protección frente a abusos,
   * tal como la confirme VXG (con su servicio de protección de datos). `null` = sin confirmar.
   */
  baseJuridicaGestion: string | null;
  baseJuridicaAbusos: string | null;
  /** Plazos de conservación (días). */
  conservacionContactosDias: number | null;
  conservacionFotosRechazadasDias: number | null;
  conservacionIncidenciasNoPublicadasDias: number | null;
  conservacionAuditoriaDias: number | null;
  /**
   * Fecha en que VXG aprobó expresamente los plazos (texto para la web). `null` = plazos
   * provisionales, pendientes de aprobación. Aprobar los plazos NO activa el borrado automático.
   */
  plazosAprobadosEn: string | null;
  /**
   * true solo cuando se haya ACTIVADO la purga automática en producción
   * (gsb.configuracion.aprobado_por_vxg = true, con autorización expresa aparte).
   */
  borradoAutomaticoActivo: boolean;
  /**
   * Fecha desde la que se hacen copias de seguridad cifradas en GitHub (texto para la web).
   * `null` = copias SIN ACTIVAR (P-41). Se rellena en la misma PR que precede a la activación:
   * el flujo de copias se niega a copiar mientras sea null (scripts/copias/activacion.mjs, GSB-204).
   */
  copiasCifradasDesde: string | null;
};

/**
 * Responsable y correo de privacidad facilitados por VXG (GSB-023, 3/12/2026). Forma jurídica, NIF
 * y domicilio registrado facilitados por la dirección (GSB-106, de la documentación de
 * SoftwareLOPD y de la Secretaría General). Bases jurídicas y plazos de conservación: APROBADOS
 * por VXG el 06/12/2026 (VXG-GSB-001, docs/acuerdos-vxg/VXG-GSB-001.md). Es una aprobación interna
 * de VXG, no una validación jurídica externa. Los plazos coinciden con los valores de
 * gsb.configuracion; el borrado automático sigue SIN ACTIVAR (aprobado_por_vxg = false).
 */
/**
 * Textos de las bases jurídicas (GSB-116; ponderación en docs/ponderacion-interes-legitimo.md).
 * APERTURA (GSB-118): aprobadas por VXG el 06/12/2026 (VXG-GSB-001). Si VXG aprueba otra redacción,
 * se sustituye aquí. La recepción vuelve a cerrarse poniendo `baseJuridicaGestion` o
 * `baseJuridicaAbusos` a `null` y, en el servidor, borrando el secreto `GSB_RECEPCION`.
 */
export const BASES_JURIDICAS_PROPUESTAS = {
  gestion:
    'interés legítimo de Vecinos por Guadarrama en detectar, documentar y dar a conocer las barreras de accesibilidad del municipio (artículo 6.1.f del RGPD). Puedes oponerte en cualquier momento escribiendo al correo de privacidad',
  abusos:
    'interés legítimo en proteger la plataforma frente a envíos abusivos y garantizar su seguridad (artículo 6.1.f y considerando 49 del RGPD)',
} as const;

const PENDIENTES: DatosLegales = {
  responsable: 'Vecinos por Guadarrama',
  formaJuridica: 'Partido político',
  correoPrivacidad: 'secretariageneralvxg@gmail.com',
  domicilio: 'Calle Nuevo Guadarrama, 16, 4.º D, 28440 Guadarrama (Madrid)',
  nif: 'G88307038',
  baseJuridicaGestion: BASES_JURIDICAS_PROPUESTAS.gestion,
  baseJuridicaAbusos: BASES_JURIDICAS_PROPUESTAS.abusos,
  conservacionContactosDias: 365,
  conservacionFotosRechazadasDias: 30,
  conservacionIncidenciasNoPublicadasDias: 365,
  conservacionAuditoriaDias: 1095,
  plazosAprobadosEn: '6 de diciembre de 2026',
  borradoAutomaticoActivo: false,
  copiasCifradasDesde: null,
};

/**
 * Solo en la compilación de PRUEBAS (`npm run build:pruebas`, API ficticia, ADR-0017) se
 * inyectan datos legales claramente ficticios desde `tests/datos-prueba/legal.json` (vía
 * next.config), para poder probar el formulario. En producción no existen en el código.
 */
const DE_PRUEBA = process.env.NEXT_PUBLIC_GSB_DATOS_LEGALES_PRUEBA;

export const datosLegales: DatosLegales = DE_PRUEBA
  ? { ...PENDIENTES, ...(JSON.parse(DE_PRUEBA) as Partial<DatosLegales>) }
  : PENDIENTES;

export function legalConfirmado(d: DatosLegales = datosLegales): boolean {
  return Boolean(
    d.responsable?.trim() &&
    d.correoPrivacidad?.trim() &&
    d.baseJuridicaGestion?.trim() &&
    d.baseJuridicaAbusos?.trim(),
  );
}
