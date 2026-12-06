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
  /** Plazos de conservación aprobados por VXG (días). */
  conservacionContactosDias: number | null;
  conservacionFotosRechazadasDias: number | null;
  /** true mientras VXG no haya aprobado expresamente los plazos (gsb.configuracion.aprobado_por_vxg). */
  plazosProvisionales: boolean;
};

/**
 * Responsable y correo de privacidad facilitados por VXG (GSB-023, 3/12/2026). Forma jurídica, NIF
 * y domicilio registrado facilitados por la dirección (GSB-106, de la documentación de
 * SoftwareLOPD y de la Secretaría General). Bases jurídicas: SIN CONFIRMAR (consulta de VXG a su
 * servicio de protección de datos); mientras sean `null`, la recepción sigue cerrada.
 * Plazos de conservación PROVISIONALES (GSB-046): son los valores iniciales de gsb.configuracion
 * (migración 20261203100000_fundamentos.sql), sin aprobación acreditada de VXG. No se cambian
 * ni se marcan como aprobados sin confirmación expresa de la dirección.
 */
/**
 * Textos PROPUESTOS de las bases jurídicas (GSB-116; ponderación en
 * docs/ponderacion-interes-legitimo.md). NO están en vigor: la recepción sigue cerrada mientras
 * `baseJuridicaGestion` y `baseJuridicaAbusos` sean `null`.
 *
 * Para abrir la recepción, SOLO tras la decisión expresa de VXG, se sustituyen esos dos `null` por
 * `BASES_JURIDICAS_PROPUESTAS.gestion` y `BASES_JURIDICAS_PROPUESTAS.abusos` (o por el texto que
 * VXG apruebe) en una PR revisada.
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
  baseJuridicaGestion: null,
  baseJuridicaAbusos: null,
  conservacionContactosDias: 365,
  conservacionFotosRechazadasDias: 30,
  plazosProvisionales: true,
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
