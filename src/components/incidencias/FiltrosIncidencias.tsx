'use client';

import { CATEGORIAS, INFO_ESTADOS, NOMBRES_PERFILES } from '@/lib/incidencias/catalogos';
import { FILTROS_VACIOS, hayFiltros, type Filtros } from '@/lib/incidencias/filtros';
import {
  ESTADOS_PUBLICOS,
  PERFILES,
  type EstadoPublico,
  type Perfil,
} from '@/lib/incidencias/tipos';

type Props = { filtros: Filtros; onCambio: (f: Filtros) => void };

const claseCampo =
  'mt-1 block min-h-11 w-full rounded-md border-2 border-borde bg-blanco px-3 py-2 text-base text-tinta';

/**
 * Filtros del mapa y del listado. Cambiar un filtro no cambia de contexto (WCAG 3.2.2):
 * solo actualiza los resultados, y el recuento se anuncia en una región de estado.
 */
export function FiltrosIncidencias({ filtros, onCambio }: Props) {
  return (
    <form
      aria-labelledby="titulo-filtros"
      className="rounded-lg border border-borde-suave bg-azul-50 p-4"
      onSubmit={(e) => e.preventDefault()}
    >
      <h3 id="titulo-filtros" className="text-base font-bold text-azul-900">
        Filtrar incidencias
      </h3>
      <div className="mt-2 grid gap-4 md:grid-cols-3">
        <div>
          <label htmlFor="filtro-categoria" className="font-semibold">
            Tipo de dificultad
          </label>
          <select
            id="filtro-categoria"
            className={claseCampo}
            value={filtros.categoria}
            onChange={(e) => onCambio({ ...filtros, categoria: e.target.value })}
          >
            <option value="">Todos los tipos</option>
            {CATEGORIAS.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="filtro-estado" className="font-semibold">
            Estado
          </label>
          <select
            id="filtro-estado"
            className={claseCampo}
            value={filtros.estado}
            onChange={(e) => onCambio({ ...filtros, estado: e.target.value as EstadoPublico | '' })}
          >
            <option value="">Todos los estados</option>
            {ESTADOS_PUBLICOS.map((e) => (
              <option key={e} value={e}>
                {INFO_ESTADOS[e].nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="filtro-perfil" className="font-semibold">
            Personas afectadas
          </label>
          <select
            id="filtro-perfil"
            className={claseCampo}
            value={filtros.perfil}
            onChange={(e) => onCambio({ ...filtros, perfil: e.target.value as Perfil | '' })}
          >
            <option value="">Todas</option>
            {PERFILES.map((p) => (
              <option key={p} value={p}>
                {NOMBRES_PERFILES[p]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {hayFiltros(filtros) && (
        <button
          type="button"
          className="boton boton-secundario mt-4"
          onClick={() => onCambio(FILTROS_VACIOS)}
        >
          Quitar los filtros
        </button>
      )}
    </form>
  );
}
