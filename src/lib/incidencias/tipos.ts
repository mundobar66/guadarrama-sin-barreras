export const ESTADOS_PUBLICOS = [
  'publicada',
  'documentada',
  'comunicada',
  'en_proceso',
  'solucionada',
] as const;

export type EstadoPublico = (typeof ESTADOS_PUBLICOS)[number];

export const PERFILES = [
  'movilidad_reducida',
  'discapacidad_fisica',
  'discapacidad_visual',
  'discapacidad_auditiva',
  'discapacidad_cognitiva',
  'personas_mayores',
  'carritos_infantiles',
] as const;

export type Perfil = (typeof PERFILES)[number];

/** Incidencia tal como la devuelve `api.incidencias_publicas` (ya validada). */
export type IncidenciaPublica = {
  codigo: string;
  titulo: string;
  descripcion: string;
  lat: number;
  lng: number;
  referenciaLugar: string | null;
  estado: EstadoPublico;
  categorias: string[];
  perfiles: Perfil[];
  publicadaEn: string | null;
  actualizadaEn: string | null;
  solucionadaEn: string | null;
  notaPublica: string | null;
};

export type FotoPublica = {
  tipo: 'antes' | 'despues';
  url: string;
  textoAlternativo: string;
};

export type ActuacionPublica = {
  autor: 'vxg' | 'ayuntamiento';
  descripcion: string;
  fecha: string;
  acreditada: boolean;
};

export type CambioEstado = { estado: EstadoPublico; fecha: string };

/** Ficha completa (`api.incidencia_publica`). */
export type DetalleIncidencia = IncidenciaPublica & {
  fotos: FotoPublica[];
  actuaciones: ActuacionPublica[];
  historial: CambioEstado[];
};
