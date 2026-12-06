'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { conexionDatos } from '@/config/datos';
import { sitio } from '@/config/site';
import { ErrorDatos, PATRON_CODIGO_PUBLICO, obtenerIncidencia } from '@/lib/incidencias/api';
import { INFO_ESTADOS, NOMBRES_PERFILES, nombreCategoria } from '@/lib/incidencias/catalogos';
import { fechaIso, fechaLegible } from '@/lib/incidencias/formato';
import type { DetalleIncidencia } from '@/lib/incidencias/tipos';
import { EtiquetaEstado, IconoEstado } from './IconoEstado';
import { MapaCargable } from './MapaCargable';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'no-encontrada' }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'lista'; incidencia: DetalleIncidencia };

const claseH1 = 'text-3xl font-bold text-azul-900 md:text-4xl';
const claseH2 = 'text-xl font-bold text-azul-900 md:text-2xl';

export function FichaIncidencia() {
  const codigo = (useSearchParams().get('id') ?? '').trim().toUpperCase();
  const valido = PATRON_CODIGO_PUBLICO.test(codigo) && conexionDatos.configurada;
  const [resultado, setResultado] = useState<{ codigo: string; estado: Estado } | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!valido) return;
    let vigente = true;
    obtenerIncidencia(codigo)
      .then(
        (inc) =>
          vigente &&
          setResultado({
            codigo,
            estado: inc ? { tipo: 'lista', incidencia: inc } : { tipo: 'no-encontrada' },
          }),
      )
      .catch(
        (e: unknown) =>
          vigente &&
          setResultado({
            codigo,
            estado: {
              tipo: 'error',
              mensaje: e instanceof ErrorDatos ? e.message : 'Error inesperado.',
            },
          }),
      );
    return () => {
      vigente = false;
    };
  }, [codigo, valido]);

  const estado: Estado = !valido
    ? { tipo: 'no-encontrada' }
    : resultado?.codigo === codigo
      ? resultado.estado
      : { tipo: 'cargando' };

  const tituloDocumento =
    estado.tipo === 'lista'
      ? `${estado.incidencia.titulo} · ${sitio.nombre}`
      : estado.tipo === 'no-encontrada'
        ? `Incidencia no encontrada · ${sitio.nombre}`
        : null;
  useEffect(() => {
    if (tituloDocumento) document.title = tituloDocumento;
  }, [tituloDocumento]);

  const volver = (
    <p className="mt-8">
      <Link href="/" className="font-semibold">
        Volver al mapa de incidencias
      </Link>
    </p>
  );

  if (estado.tipo === 'cargando') {
    return (
      <>
        <h1 className={claseH1}>Ficha de incidencia</h1>
        <p role="status" className="mt-4">
          Cargando la incidencia…
        </p>
      </>
    );
  }
  if (estado.tipo === 'no-encontrada') {
    return (
      <>
        <h1 className={claseH1}>Incidencia no encontrada</h1>
        <p className="texto-legible mt-4" data-testid="incidencia-no-encontrada">
          No hay ninguna incidencia publicada con el código «{codigo || 'sin código'}». Puede que el
          enlace esté incompleto o que la incidencia todavía no se haya publicado.
        </p>
        {volver}
      </>
    );
  }
  if (estado.tipo === 'error') {
    return (
      <>
        <h1 className={claseH1}>Ficha de incidencia</h1>
        <div
          role="alert"
          className="texto-legible mt-4 rounded-md border-l-4 border-error-texto bg-error-fondo p-4 text-error-texto"
        >
          <p className="font-semibold">No se ha podido cargar la incidencia.</p>
          <p>{estado.mensaje}</p>
        </div>
        {volver}
      </>
    );
  }

  const inc = estado.incidencia;
  const grupos = [
    { nombre: 'Antes', fotos: inc.fotos.filter((f) => f.tipo === 'antes') },
    { nombre: 'Después', fotos: inc.fotos.filter((f) => f.tipo === 'despues') },
  ].filter((g) => g.fotos.length > 0);

  return (
    <article aria-labelledby="titulo-incidencia">
      <p className="font-semibold text-tinta-suave">
        Incidencia <span data-testid="codigo-incidencia">{inc.codigo}</span>
      </p>
      <h1 id="titulo-incidencia" ref={titulo} className={claseH1}>
        {inc.titulo}
      </h1>
      <p className="mt-3 text-lg">
        <EtiquetaEstado estado={inc.estado} />
      </p>

      <dl className="mt-6 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold">Tipo de dificultad</dt>
        <dd>
          {inc.categorias.length
            ? inc.categorias.map(nombreCategoria).join(', ')
            : 'Sin clasificar'}
        </dd>
        <dt className="font-semibold">Personas afectadas</dt>
        <dd>
          {inc.perfiles.length
            ? inc.perfiles.map((p) => NOMBRES_PERFILES[p]).join(', ')
            : 'No indicado'}
        </dd>
        {inc.referenciaLugar && (
          <>
            <dt className="font-semibold">Lugar</dt>
            <dd>{inc.referenciaLugar}</dd>
          </>
        )}
        {inc.publicadaEn && (
          <>
            <dt className="font-semibold">Publicada</dt>
            <dd>
              <time dateTime={fechaIso(inc.publicadaEn)}>{fechaLegible(inc.publicadaEn)}</time>
            </dd>
          </>
        )}
        {inc.solucionadaEn && (
          <>
            <dt className="font-semibold">Solucionada y comprobada</dt>
            <dd>
              <time dateTime={fechaIso(inc.solucionadaEn)}>{fechaLegible(inc.solucionadaEn)}</time>
            </dd>
          </>
        )}
      </dl>

      <section aria-labelledby="titulo-descripcion" className="mt-8">
        <h2 id="titulo-descripcion" className={claseH2}>
          Descripción
        </h2>
        <p className="texto-legible mt-2 whitespace-pre-line">{inc.descripcion}</p>
        {inc.notaPublica && (
          <p className="texto-legible mt-4 rounded-md border-l-4 border-azul-700 bg-azul-50 p-4">
            <strong>Nota de {sitio.promotorSiglas}:</strong> {inc.notaPublica}
          </p>
        )}
      </section>

      <section aria-labelledby="titulo-ubicacion" className="mt-8">
        <h2 id="titulo-ubicacion" className={claseH2}>
          Ubicación
        </h2>
        <p className="mt-2">
          Coordenadas: {inc.lat.toFixed(5)}, {inc.lng.toFixed(5)}.{' '}
          <a
            href={`https://www.openstreetmap.org/?mlat=${inc.lat}&mlon=${inc.lng}#map=19/${inc.lat}/${inc.lng}`}
          >
            Abrir en OpenStreetMap<span className="sr-only"> (sitio externo)</span>
          </a>
        </p>
        <div className="mt-3">
          <MapaCargable
            incidencias={[inc]}
            individual
            etiqueta={`Ubicación de la incidencia ${inc.codigo}`}
          />
        </div>
      </section>

      {inc.fotos.length > 0 && (
        <section aria-labelledby="titulo-fotos" className="mt-8">
          <h2 id="titulo-fotos" className={claseH2}>
            Fotografías
          </h2>
          {grupos.map(({ nombre, fotos }) => (
            <div key={nombre} className="mt-3">
              <h3 className="text-lg font-bold">{nombre}</h3>
              <ul className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {fotos.map((f) => (
                  <li key={f.url}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- exportación estática; imagen ya recodificada */}
                    <img
                      src={f.url}
                      alt={f.textoAlternativo}
                      loading="lazy"
                      className="w-full rounded-md border border-borde-suave"
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <section aria-labelledby="titulo-actuaciones" className="mt-8">
        <h2 id="titulo-actuaciones" className={claseH2}>
          Actuaciones
        </h2>
        {inc.actuaciones.length === 0 ? (
          <p className="mt-2">Todavía no hay actuaciones registradas.</p>
        ) : (
          <ol className="mt-3 grid gap-3">
            {inc.actuaciones.map((a, i) => (
              <li key={i} className="rounded-lg border border-borde-suave p-4" data-autor={a.autor}>
                <p className="font-semibold">
                  {a.autor === 'vxg'
                    ? `Actuación de ${sitio.promotor} (${sitio.promotorSiglas})`
                    : 'Actuación del Ayuntamiento'}
                  {a.acreditada && (
                    <span className="ml-2 rounded bg-verde-50 px-2 py-0.5 text-sm text-verde-700">
                      Acreditada documentalmente
                    </span>
                  )}
                </p>
                <p className="text-sm text-tinta-suave">
                  <time dateTime={fechaIso(a.fecha)}>{fechaLegible(a.fecha)}</time>
                </p>
                <p className="mt-1">{a.descripcion}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      {inc.historial.length > 0 && (
        <section aria-labelledby="titulo-historial" className="mt-8">
          <h2 id="titulo-historial" className={claseH2}>
            Historial
          </h2>
          <ol className="mt-3 grid gap-2">
            {inc.historial.map((h, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <IconoEstado estado={h.estado} />
                <span className="font-semibold">{INFO_ESTADOS[h.estado].nombre}</span>
                <span className="text-tinta-suave">
                  · <time dateTime={fechaIso(h.fecha)}>{fechaLegible(h.fecha)}</time>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {volver}
    </article>
  );
}
