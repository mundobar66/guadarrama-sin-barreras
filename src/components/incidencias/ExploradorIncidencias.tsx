'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { conexionDatos } from '@/config/datos';
import { ErrorDatos, obtenerIncidenciasPublicas } from '@/lib/incidencias/api';
import {
  FILTROS_VACIOS,
  filtrarIncidencias,
  filtrosAUrl,
  filtrosDesdeUrl,
  hayFiltros,
  textoResultados,
  type Filtros,
} from '@/lib/incidencias/filtros';
import type { IncidenciaPublica } from '@/lib/incidencias/tipos';
import { FiltrosIncidencias } from './FiltrosIncidencias';
import { Leyenda } from './Leyenda';
import { ListadoIncidencias } from './ListadoIncidencias';
import { MapaCargable } from './MapaCargable';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'sin-configurar' }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'listo'; incidencias: IncidenciaPublica[]; truncado: boolean };

/** Mapa público + filtros + leyenda + listado equivalente (fase F2). */
export function ExploradorIncidencias() {
  const [estado, setEstado] = useState<Estado>(
    conexionDatos.configurada ? { tipo: 'cargando' } : { tipo: 'sin-configurar' },
  );
  // Filtros iniciales desde la URL (enlaces compartibles). No afectan al HTML inicial:
  // los filtros solo se muestran cuando han llegado los datos.
  const [filtros, setFiltros] = useState<Filtros>(() =>
    typeof window === 'undefined'
      ? FILTROS_VACIOS
      : filtrosDesdeUrl(new URLSearchParams(window.location.search)),
  );
  const [seleccion, setSeleccion] = useState<{ codigo: string; vez: number } | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (!conexionDatos.configurada) return;
    let vigente = true;
    obtenerIncidenciasPublicas()
      .then(
        ({ incidencias, truncado }) =>
          vigente && setEstado({ tipo: 'listo', incidencias, truncado }),
      )
      .catch(
        (e: unknown) =>
          vigente &&
          setEstado({
            tipo: 'error',
            mensaje: e instanceof ErrorDatos ? e.message : 'Se ha producido un error inesperado.',
          }),
      );
    return () => {
      vigente = false;
    };
  }, [intento]);

  const cambiarFiltros = useCallback((f: Filtros) => {
    setFiltros(f);
    const url = `${window.location.pathname}${filtrosAUrl(f)}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', url);
  }, []);

  const todas = useMemo(() => (estado.tipo === 'listo' ? estado.incidencias : []), [estado]);
  const visibles = useMemo(() => filtrarIncidencias(todas, filtros), [todas, filtros]);

  const verEnMapa = useCallback((codigo: string) => {
    setSeleccion((s) => ({ codigo, vez: (s?.vez ?? 0) + 1 }));
    document.getElementById('titulo-mapa')?.scrollIntoView({ block: 'start' });
  }, []);

  return (
    <section aria-labelledby="titulo-explorador" className="grid gap-6">
      <div>
        <h2 id="titulo-explorador" className="text-2xl font-bold text-azul-900 md:text-3xl">
          Mapa de problemas de accesibilidad de Guadarrama
        </h2>
        <p className="texto-legible mt-2">
          Problemas de accesibilidad revisados y publicados en todo el término municipal, incluidas
          urbanizaciones y barrios periféricos. La misma información aparece en la lista{' '}
          <a href="#titulo-listado">Problemas de accesibilidad detectados</a>, debajo del mapa.
        </p>
      </div>

      {estado.tipo === 'sin-configurar' && (
        <p
          className="texto-legible rounded-md border-l-4 border-azul-700 bg-azul-50 p-4"
          data-testid="aviso-sin-datos"
        >
          Todavía no hay incidencias publicadas. La comunicación de incidencias se abrirá en una
          próxima versión; mientras tanto, el mapa se muestra vacío.
        </p>
      )}
      {estado.tipo === 'error' && (
        <div
          role="alert"
          className="texto-legible rounded-md border-l-4 border-error-texto bg-error-fondo p-4 text-error-texto"
        >
          <p className="font-semibold">No se han podido cargar las incidencias.</p>
          <p>{estado.mensaje}</p>
          <button
            type="button"
            className="boton boton-secundario mt-3"
            onClick={() => {
              setEstado({ tipo: 'cargando' });
              setIntento((n) => n + 1);
            }}
          >
            Volver a intentarlo
          </button>
        </div>
      )}

      {estado.tipo === 'listo' && todas.length > 0 && (
        <FiltrosIncidencias filtros={filtros} onCambio={cambiarFiltros} />
      )}

      <p role="status" className="font-semibold" data-testid="recuento">
        {estado.tipo === 'cargando' && 'Cargando incidencias…'}
        {estado.tipo === 'listo' &&
          textoResultados(todas.length, visibles.length, hayFiltros(filtros))}
        {estado.tipo === 'listo' && estado.truncado && ' Se muestran solo las 2000 más recientes.'}
      </p>

      <section aria-labelledby="titulo-mapa" className="grid gap-3">
        <h3 id="titulo-mapa" className="sr-only">
          Mapa
        </h3>
        <p id="ayuda-mapa" className="text-sm text-tinta-suave">
          Para mover el mapa con el teclado, sitúate en él y usa las flechas; con + y − se acerca y
          se aleja. Cada marcador abre un resumen de la incidencia.
        </p>
        <MapaCargable
          incidencias={visibles}
          seleccion={seleccion}
          etiqueta="Mapa de incidencias de Guadarrama"
          idDescripcion="ayuda-mapa"
        />
        <p className="text-sm text-tinta-suave">
          Mapa de OpenStreetMap: al mostrarlo, tu navegador descarga las imágenes del mapa de los
          servidores de OpenStreetMap.
        </p>
      </section>

      <Leyenda />

      <section aria-labelledby="titulo-listado" className="grid gap-3">
        <h3 id="titulo-listado" className="scroll-mt-4 text-xl font-bold text-azul-900 md:text-2xl">
          Problemas de accesibilidad detectados
        </h3>
        {estado.tipo === 'listo' && visibles.length > 0 ? (
          <ListadoIncidencias
            key={filtrosAUrl(filtros)}
            incidencias={visibles}
            onVerEnMapa={verEnMapa}
          />
        ) : (
          <p className="text-tinta-suave">
            {estado.tipo === 'cargando'
              ? 'Cargando…'
              : estado.tipo === 'listo' && todas.length > 0
                ? 'Ninguna incidencia cumple los filtros elegidos.'
                : 'No hay incidencias que mostrar.'}
          </p>
        )}
      </section>
    </section>
  );
}
