/**
 * Datos legales para la información de privacidad.
 *
 * SOLO se rellenan con datos CONFIRMADOS POR VXG (CLAUDE.md: no se inventan datos legales ni
 * se asume la forma jurídica). Mientras `responsable` o `correoPrivacidad` sean `null`, el
 * formulario de comunicación NO se activa y la página de privacidad lo indica.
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
  /** Plazos de conservación aprobados por VXG (días). */
  conservacionContactosDias: number | null;
  conservacionFotosRechazadasDias: number | null;
  /** true mientras VXG no haya aprobado expresamente los plazos (gsb.configuracion.aprobado_por_vxg). */
  plazosProvisionales: boolean;
};

/**
 * Responsable y correo de privacidad facilitados por VXG (GSB-023, 3/12/2026).
 * Plazos de conservación PROVISIONALES (GSB-046): son los valores iniciales de gsb.configuracion
 * (migración 20261203100000_fundamentos.sql), sin aprobación acreditada de VXG. No se cambian
 * ni se marcan como aprobados sin confirmación expresa de la dirección.
 * No se indica forma jurídica, domicilio ni NIF (no facilitados).
 */
const PENDIENTES: DatosLegales = {
  responsable: 'Vecinos por Guadarrama (VXG)',
  formaJuridica: null,
  correoPrivacidad: 'secretariageneralvxg@gmail.com',
  domicilio: null,
  nif: null,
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
  return Boolean(d.responsable?.trim() && d.correoPrivacidad?.trim());
}
