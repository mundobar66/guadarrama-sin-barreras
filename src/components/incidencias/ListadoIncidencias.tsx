'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { nombreCategoria } from '@/lib/incidencias/catalogos';
import { fechaIso, fechaLegible } from '@/lib/incidencias/formato';
import type { IncidenciaPublica } from '@/lib/incidencias/tipos';
import { EtiquetaEstado } from './IconoEstado';

const POR_PAGINA = 20;

type Props = {
  incidencias: readonly IncidenciaPublica[];
  /** Muestra la incidencia en el mapa (alternativa por teclado al clic en el marcador). */
  onVerEnMapa?: (codigo: string) => void;
};

/**
 * LISTADO EQUIVALENTE AL MAPA: contiene la misma información que los marcadores para quien
 * no pueda o no quiera usar el mapa. Se muestra siempre, no solo como alternativa oculta.
 */
export function ListadoIncidencias({ incidencias, onVerEnMapa }: Props) {
  // Al cambiar los filtros, el componente padre lo vuelve a montar (key) y empieza en la página 1.
  const [visibles, setVisibles] = useState(POR_PAGINA);
  const primeraNueva = useRef<HTMLAnchorElement>(null);
  const enfocarPendiente = useRef(false);

  // Tras «Mostrar más», el foco pasa a la primera incidencia nueva (no se pierde).
  useEffect(() => {
    if (enfocarPendiente.current) {
      enfocarPendiente.current = false;
      primeraNueva.current?.focus();
    }
  }, [visibles]);

  if (incidencias.length === 0) return null;
  const mostradas = incidencias.slice(0, visibles);

  return (
    <>
      <ol className="grid gap-4" aria-label="Incidencias">
        {mostradas.map((inc, i) => (
          <li key={inc.codigo} className="rounded-lg border border-borde-suave bg-blanco p-4">
            <h4 className="text-lg font-bold">
              <Link
                href={`/incidencia/?id=${encodeURIComponent(inc.codigo)}`}
                ref={i === visibles - POR_PAGINA && i > 0 ? primeraNueva : undefined}
                className="text-azul-700"
              >
                {inc.titulo}
              </Link>
            </h4>
            <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
              <dt className="font-semibold">Estado</dt>
              <dd>
                <EtiquetaEstado estado={inc.estado} />
              </dd>
              <dt className="font-semibold">Código</dt>
              <dd>{inc.codigo}</dd>
              {inc.referenciaLugar && (
                <>
                  <dt className="font-semibold">Lugar</dt>
                  <dd>{inc.referenciaLugar}</dd>
                </>
              )}
              <dt className="font-semibold">Tipo de dificultad</dt>
              <dd>
                {inc.categorias.length
                  ? inc.categorias.map(nombreCategoria).join(', ')
                  : 'Sin clasificar'}
              </dd>
              {inc.publicadaEn && (
                <>
                  <dt className="font-semibold">Publicada</dt>
                  <dd>
                    <time dateTime={fechaIso(inc.publicadaEn)}>
                      {fechaLegible(inc.publicadaEn)}
                    </time>
                  </dd>
                </>
              )}
            </dl>
            {onVerEnMapa && (
              <button
                type="button"
                className="boton boton-secundario mt-3 text-sm"
                onClick={() => onVerEnMapa(inc.codigo)}
              >
                Ver en el mapa <span className="sr-only">la incidencia «{inc.titulo}»</span>
              </button>
            )}
          </li>
        ))}
      </ol>
      {visibles < incidencias.length && (
        <button
          type="button"
          className="boton boton-primario mt-4"
          onClick={() => {
            enfocarPendiente.current = true;
            setVisibles((v) => v + POR_PAGINA);
          }}
        >
          Mostrar más incidencias ({incidencias.length - visibles} restantes)
        </button>
      )}
    </>
  );
}
