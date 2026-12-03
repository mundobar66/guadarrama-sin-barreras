import { CATEGORIAS } from './catalogos';
import {
  ESTADOS_PUBLICOS,
  PERFILES,
  type EstadoPublico,
  type IncidenciaPublica,
  type Perfil,
} from './tipos';

export type Filtros = { categoria: string; estado: EstadoPublico | ''; perfil: Perfil | '' };

export const FILTROS_VACIOS: Filtros = { categoria: '', estado: '', perfil: '' };

export function filtrarIncidencias(
  lista: readonly IncidenciaPublica[],
  f: Filtros,
): IncidenciaPublica[] {
  return lista.filter(
    (i) =>
      (!f.categoria || i.categorias.includes(f.categoria)) &&
      (!f.estado || i.estado === f.estado) &&
      (!f.perfil || i.perfiles.includes(f.perfil)),
  );
}

export const hayFiltros = (f: Filtros) => Boolean(f.categoria || f.estado || f.perfil);

/** Lee los filtros de la URL (?categoria=&estado=&perfil=), ignorando valores desconocidos. */
export function filtrosDesdeUrl(params: URLSearchParams): Filtros {
  const categoria = params.get('categoria') ?? '';
  const estado = params.get('estado') ?? '';
  const perfil = params.get('perfil') ?? '';
  return {
    categoria: CATEGORIAS.some((c) => c.slug === categoria) ? categoria : '',
    estado: (ESTADOS_PUBLICOS as readonly string[]).includes(estado)
      ? (estado as EstadoPublico)
      : '',
    perfil: (PERFILES as readonly string[]).includes(perfil) ? (perfil as Perfil) : '',
  };
}

export function filtrosAUrl(f: Filtros): string {
  const p = new URLSearchParams();
  if (f.categoria) p.set('categoria', f.categoria);
  if (f.estado) p.set('estado', f.estado);
  if (f.perfil) p.set('perfil', f.perfil);
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** Texto del recuento de resultados, con concordancia en singular y plural. */
export function textoResultados(total: number, visibles: number, filtrado: boolean): string {
  if (total === 0) return 'Todavía no hay incidencias publicadas.';
  const publicadas = total === 1 ? '1 incidencia publicada' : `${total} incidencias publicadas`;
  if (!filtrado) return `${publicadas}.`;
  if (visibles === 0) return `Ninguna incidencia cumple los filtros (hay ${publicadas}).`;
  const verbo = visibles === 1 ? 'cumple' : 'cumplen';
  return `${visibles} de ${total} ${verbo} los filtros.`;
}
