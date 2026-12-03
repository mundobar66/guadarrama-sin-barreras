import type { EstadoPublico, Perfil } from './tipos';

export type InfoEstado = {
  nombre: string;
  descripcion: string;
  /** Clase de Tailwind con el color de fondo del estado (token de globals.css). */
  clase: string;
  /** Trazado SVG del icono (viewBox 0 0 24 24), dibujado en blanco sobre el color. */
  icono: string;
};

/**
 * Estados visibles al público. El color nunca va solo: cada estado tiene icono y nombre.
 * Coincide con gsb.estados_publicos() (prueba en tests/unit/catalogos.test.ts).
 */
export const INFO_ESTADOS: Record<EstadoPublico, InfoEstado> = {
  publicada: {
    nombre: 'Detectada',
    descripcion: 'Validada y publicada. Pendiente de documentar.',
    clase: 'bg-estado-publicada',
    icono: 'M12 6v7M12 17.5v.5',
  },
  documentada: {
    nombre: 'Documentada',
    descripcion: 'Con la documentación completa para trasladarla al Ayuntamiento.',
    clase: 'bg-estado-documentada',
    icono: 'M8 7h8M8 11h8M8 15h5',
  },
  comunicada: {
    nombre: 'Comunicada',
    descripcion: 'Trasladada al Ayuntamiento.',
    clase: 'bg-estado-comunicada',
    icono: 'M6 12h11M13 7l5 5-5 5',
  },
  en_proceso: {
    nombre: 'En proceso',
    descripcion: 'El Ayuntamiento está actuando.',
    clase: 'bg-estado-en-proceso',
    icono: 'M12 7v5l3.5 2',
  },
  solucionada: {
    nombre: 'Solucionada',
    descripcion: 'Solucionada y comprobada.',
    clase: 'bg-estado-solucionada',
    icono: 'M7 12.5l3.2 3.2L17 9',
  },
};

/**
 * Catálogo de categorías (GSB-008). Copia de la migración 20261203100100_incidencias.sql,
 * usada para mostrar nombres y filtros sin esperar a la red. Si la API devuelve una
 * categoría que no está aquí, se muestra su identificador.
 */
export const CATEGORIAS: readonly { slug: string; nombre: string }[] = [
  { slug: 'aceras-pavimentos', nombre: 'Aceras y pavimentos' },
  { slug: 'vados-rebajes', nombre: 'Vados y rebajes' },
  { slug: 'escalones-sin-rampa', nombre: 'Escalones y ausencia de rampas' },
  { slug: 'rampas-inadecuadas', nombre: 'Rampas inadecuadas' },
  { slug: 'obstaculos-via-publica', nombre: 'Obstáculos en la vía pública' },
  { slug: 'pasos-peatones', nombre: 'Pasos de peatones' },
  { slug: 'aparcamiento-pmr', nombre: 'Aparcamientos para personas con movilidad reducida' },
  { slug: 'accesos-edificios-publicos', nombre: 'Accesos a edificios públicos' },
  { slug: 'paradas-transporte', nombre: 'Paradas y transporte público' },
  { slug: 'parques-espacios-publicos', nombre: 'Parques y espacios públicos' },
  { slug: 'senalizacion-iluminacion', nombre: 'Señalización e iluminación' },
  { slug: 'barreras-visuales', nombre: 'Barreras visuales' },
  { slug: 'barreras-auditivas', nombre: 'Barreras auditivas' },
  { slug: 'barreras-cognitivas', nombre: 'Barreras cognitivas y de comprensión' },
  { slug: 'otras', nombre: 'Otras barreras de accesibilidad' },
];

export function nombreCategoria(slug: string): string {
  return CATEGORIAS.find((c) => c.slug === slug)?.nombre ?? slug;
}

export const NOMBRES_PERFILES: Record<Perfil, string> = {
  movilidad_reducida: 'Movilidad reducida',
  discapacidad_fisica: 'Discapacidad física',
  discapacidad_visual: 'Discapacidad visual',
  discapacidad_auditiva: 'Discapacidad auditiva',
  discapacidad_cognitiva: 'Discapacidad cognitiva',
  personas_mayores: 'Personas mayores',
  carritos_infantiles: 'Carritos infantiles',
};

/**
 * Ámbito del mapa: rectángulo PROVISIONAL del término municipal (igual que
 * `limites_municipio` en gsb.configuracion). Pendiente del polígono oficial (P-11).
 */
export const LIMITES_MUNICIPIO = { latMin: 40.62, latMax: 40.78, lngMin: -4.2, lngMax: -3.98 };
export const CENTRO_MAPA: [number, number] = [40.6727, -4.0889];
