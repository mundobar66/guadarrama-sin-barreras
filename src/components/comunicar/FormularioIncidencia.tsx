'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { datosLegales } from '@/config/legal';
import {
  BORRADOR_VACIO,
  MAX_FOTOS,
  enviarIncidencia,
  recodificarFoto,
  validarBorrador,
  ErrorEnvio,
  type Borrador,
  type Errores,
  type Recibo,
} from '@/lib/comunicar/envio';
import { CATEGORIAS, NOMBRES_PERFILES } from '@/lib/incidencias/catalogos';
import { PERFILES, type Perfil } from '@/lib/incidencias/tipos';
import {
  cargarCallejero,
  portalCercano,
  type Callejero,
  type Sugerencia,
} from '@/lib/comunicar/callejero';
import { BuscadorDireccion, URL_CALLEJERO } from './BuscadorDireccion';
import type { ControlSelector } from './SelectorUbicacion';

const SelectorUbicacion = dynamic(() => import('./SelectorUbicacion'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[320px] items-center justify-center rounded-md border-2 border-borde-suave bg-azul-50 md:h-[400px]">
      <p>Cargando el mapa…</p>
    </div>
  ),
});

const claseCampo =
  'mt-1 block min-h-11 w-full rounded-md border-2 border-borde bg-blanco px-3 py-2 text-base text-tinta aria-[invalid=true]:border-error-texto';
const claseLeyenda = 'text-xl font-bold text-azul-900';
const claseCasilla = 'size-6 shrink-0 accent-azul-700';

type Foto = { id: number; blob: Blob; url: string };

/** Orden de los campos en el resumen de errores (el mismo que en el formulario). */
const ORDEN: (keyof Errores)[] = [
  'ubicacion',
  'referenciaLugar',
  'categoria',
  'titulo',
  'descripcion',
  'perfiles',
  'fotos',
  'contactoEmail',
  'consentimiento',
  'aceptaPrivacidad',
];
const ID_CAMPO: Record<keyof Errores, string> = {
  ubicacion: 'campo-direccion',
  referenciaLugar: 'campo-referencia',
  categoria: 'campo-categoria',
  titulo: 'campo-titulo',
  descripcion: 'campo-descripcion',
  perfiles: 'perfil-0',
  fotos: 'campo-fotos',
  contactoNombre: 'campo-nombre',
  contactoEmail: 'campo-email',
  consentimiento: 'campo-consentimiento',
  aceptaPrivacidad: 'campo-privacidad',
  lat: 'boton-gps',
  lng: 'boton-gps',
};

function MensajeError({ id, texto }: { id: string; texto?: string }) {
  if (!texto) return null;
  return (
    <p id={id} className="mt-1 font-semibold text-error-texto">
      <span aria-hidden="true">⚠ </span>
      {texto}
    </p>
  );
}

function Ayuda({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-1 text-sm text-tinta-suave">
      {children}
    </p>
  );
}

export function FormularioIncidencia() {
  const [b, setB] = useState<Borrador>(BORRADOR_VACIO);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [intentado, setIntentado] = useState(false);
  // Tras el primer intento de envío, los errores se recalculan con cada cambio.
  const errores: Errores = intentado ? validarBorrador(b, fotos.length) : {};
  const [estadoUbicacion, setEstadoUbicacion] = useState('');
  const [estadoFotos, setEstadoFotos] = useState('');
  const [procesandoFotos, setProcesandoFotos] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');
  const [recibo, setRecibo] = useState<Recibo | null>(null);
  const [copiado, setCopiado] = useState(false);
  const trampa = useRef<HTMLInputElement>(null);
  const resumen = useRef<HTMLDivElement>(null);
  const tituloRecibo = useRef<HTMLHeadingElement>(null);
  const control = useRef<ControlSelector | null>(null);
  const contador = useRef(0);
  const [mapaListo, setMapaListo] = useState(false);
  const [callejero, setCallejero] = useState<Callejero | null>(null);
  const registrarControl = useCallback((c: ControlSelector | null) => {
    control.current = c;
    setMapaListo(c !== null);
  }, []);

  const actualizar = <K extends keyof Borrador>(campo: K, valor: Borrador[K]) => {
    setB((prev) => ({ ...prev, [campo]: valor }));
  };

  // Libera las vistas previas al desmontar.
  const fotosActuales = useRef(fotos);
  fotosActuales.current = fotos;
  useEffect(() => () => fotosActuales.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  useEffect(() => {
    if (recibo) tituloRecibo.current?.focus();
  }, [recibo]);

  // Portal oficial más cercano al punto elegido, para que el vecino compruebe dónde lo ha puesto.
  const cercano = useMemo(
    () =>
      callejero && b.lat !== null && b.lng !== null ? portalCercano(callejero, b.lat, b.lng) : null,
    [callejero, b.lat, b.lng],
  );

  // Actualización funcional: la respuesta del GPS llega tarde y no debe pisar lo escrito mientras.
  const elegir = useCallback((lat: number, lng: number, origen: string, extra = '') => {
    setB((prev) => ({ ...prev, lat, lng }));
    // El callejero (archivo de esta misma web) se carga para mostrar el portal más cercano.
    cargarCallejero(URL_CALLEJERO)
      .then(setCallejero)
      .catch(() => setCallejero(null));
    setEstadoUbicacion(
      `Ubicación elegida ${origen}: ${lat.toFixed(5)}, ${lng.toFixed(5)}.${extra ? ` ${extra}` : ''}`,
    );
  }, []);

  function elegirDireccion(s: Sugerencia) {
    control.current?.irA(s.lat, s.lng, s.precision === 'portal' ? 18 : 17);
    elegir(
      s.lat,
      s.lng,
      `en ${s.etiqueta} (${s.poblacion})`,
      s.numeroNoEncontrado
        ? `El número ${s.numeroNoEncontrado} no figura en el callejero: el marcador está en la calle. Toca en el mapa el punto exacto del problema.`
        : 'Comprueba el marcador y, si hace falta, toca en el mapa el punto exacto del problema.',
    );
  }

  function usarGps() {
    if (!('geolocation' in navigator)) {
      setEstadoUbicacion(
        'Tu navegador no permite obtener la ubicación. Busca una calle o selecciona un punto en el mapa.',
      );
      return;
    }
    setEstadoUbicacion('Obteniendo tu ubicación…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        control.current?.irA(lat, lng);
        elegir(lat, lng, 'con tu ubicación actual');
      },
      (e) =>
        setEstadoUbicacion(
          e.code === e.PERMISSION_DENIED
            ? 'No has dado permiso para usar tu ubicación. Puedes buscar una calle o seleccionar un punto en el mapa.'
            : 'No se ha podido obtener tu ubicación. Puedes buscar una calle o seleccionar un punto en el mapa.',
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  function usarCentro() {
    const c = control.current?.centro();
    if (c) elegir(c.lat, c.lng, 'en el centro del mapa');
  }

  async function anadirFotos(lista: FileList | null) {
    if (!lista || lista.length === 0) return;
    const libres = MAX_FOTOS - fotos.length;
    const archivos = Array.from(lista).slice(0, Math.max(libres, 0));
    if (lista.length > libres) {
      setEstadoFotos(`Solo se admiten ${MAX_FOTOS} fotografías; se han descartado las demás.`);
    }
    if (archivos.length === 0) return;
    setProcesandoFotos(true);
    const nuevas: Foto[] = [];
    let fallidas = 0;
    for (const archivo of archivos) {
      try {
        const blob = await recodificarFoto(archivo);
        contador.current += 1;
        nuevas.push({ id: contador.current, blob, url: URL.createObjectURL(blob) });
      } catch {
        fallidas += 1;
      }
    }
    setProcesandoFotos(false);
    const total = fotos.length + nuevas.length;
    setFotos((f) => [...f, ...nuevas]);
    setEstadoFotos(
      `${nuevas.length === 1 ? 'Se ha añadido 1 fotografía' : `Se han añadido ${nuevas.length} fotografías`}` +
        (fallidas ? ` (${fallidas} no se han podido leer; prueba con otro formato)` : '') +
        `. Total: ${total} de ${MAX_FOTOS}.`,
    );
  }

  function quitarFoto(id: number, n: number) {
    setFotos((f) => {
      const quitada = f.find((x) => x.id === id);
      if (quitada) URL.revokeObjectURL(quitada.url);
      return f.filter((x) => x.id !== id);
    });
    setEstadoFotos(`Fotografía ${n} eliminada.`);
    document.getElementById('campo-fotos')?.focus();
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setIntentado(true);
    setErrorEnvio('');
    const v = validarBorrador(b, fotos.length);
    if (Object.keys(v).length > 0) {
      requestAnimationFrame(() => resumen.current?.focus());
      return;
    }
    setEnviando(true);
    try {
      const r = await enviarIncidencia(
        b,
        fotos.map((f) => f.blob),
        trampa.current?.value ?? '',
      );
      fotos.forEach((f) => URL.revokeObjectURL(f.url));
      setFotos([]);
      setRecibo(r);
    } catch (err) {
      setErrorEnvio(
        err instanceof ErrorEnvio ? err.message : 'Error inesperado. Inténtalo de nuevo.',
      );
      requestAnimationFrame(() => resumen.current?.focus());
    } finally {
      setEnviando(false);
    }
  }

  if (recibo) {
    return (
      <section
        aria-labelledby="titulo-recibo"
        className="rounded-lg border-2 border-verde-700 bg-verde-50 p-6"
        data-testid="recibo"
      >
        <h2
          id="titulo-recibo"
          ref={tituloRecibo}
          tabIndex={-1}
          className="text-2xl font-bold text-azul-900"
        >
          Comunicación recibida. ¡Gracias!
        </h2>
        <p className="mt-3">
          Hemos recibido tu comunicación con el código público{' '}
          <strong data-testid="codigo-publico">{recibo.codigoPublico}</strong>.
        </p>
        <p className="mt-2" data-testid="explicacion-revision">
          <strong>Ahora está pendiente de revisión</strong>, por eso todavía no aparece en el mapa
          público. Antes de publicar cualquier comunicación, el equipo de{' '}
          {datosLegales.responsable ?? 'moderación'} comprueba que se trata de un problema de
          accesibilidad, que la ubicación es correcta y que las fotografías no muestran caras,
          matrículas ni otros datos personales. Cuando se publique, aparecerá en el mapa y en la
          lista de problemas de accesibilidad detectados.
        </p>
        {recibo.fotosEnviadas > 0 ? (
          <p className="mt-2">
            Fotografías recibidas: {recibo.fotosRecibidas} de {recibo.fotosEnviadas}.
            {recibo.fotosRecibidas < recibo.fotosEnviadas
              ? ' Alguna no se ha podido guardar; la incidencia se ha registrado igualmente.'
              : ''}
          </p>
        ) : null}
        <div className="mt-4 rounded-md border-2 border-aviso-borde bg-aviso-fondo p-4 text-aviso-texto">
          <p className="font-bold">Tu código privado de seguimiento</p>
          <p
            className="mt-1 font-mono text-xl break-all text-tinta"
            data-testid="codigo-seguimiento"
          >
            {recibo.codigoSeguimiento}
          </p>
          <p className="mt-2">
            Guárdalo ahora: <strong>solo se muestra esta vez</strong> y no lo podemos recuperar. Es
            personal; no lo compartas. Con él puedes comprobar en cualquier momento si ya se ha
            revisado y publicado, en <Link href="/seguimiento/">Consultar mi incidencia</Link>.
          </p>
          <button
            type="button"
            className="boton boton-secundario mt-3"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(recibo.codigoSeguimiento);
                setCopiado(true);
              } catch {
                setCopiado(false);
              }
            }}
          >
            Copiar el código
          </button>
          <p role="status" className="mt-2">
            {copiado ? 'Código copiado.' : ''}
          </p>
        </div>
        <p className="mt-4">
          <Link href="/">Volver al mapa</Link>
        </p>
      </section>
    );
  }

  const clavesError = ORDEN.filter((k) => errores[k]);
  const describe = (...ids: (string | false | undefined)[]) =>
    ids.filter(Boolean).join(' ') || undefined;

  return (
    <form noValidate onSubmit={enviar} aria-describedby="nota-obligatorios" className="space-y-10">
      <p id="nota-obligatorios">
        Los campos marcados con <span aria-hidden="true">*</span>
        <span className="sr-only">un asterisco</span> son obligatorios.
      </p>

      <div ref={resumen} tabIndex={-1} className="outline-offset-4">
        {clavesError.length > 0 || errorEnvio ? (
          <div
            className="rounded-md border-2 border-error-texto bg-error-fondo p-4 text-error-texto"
            data-testid="resumen-errores"
          >
            <h2 className="text-lg font-bold">
              {errorEnvio
                ? 'No se ha podido enviar la comunicación'
                : clavesError.length === 1
                  ? 'Hay 1 dato que revisar'
                  : `Hay ${clavesError.length} datos que revisar`}
            </h2>
            {errorEnvio ? <p className="mt-1">{errorEnvio}</p> : null}
            {clavesError.length > 0 ? (
              <ul className="mt-2 list-disc pl-6">
                {clavesError.map((k) => (
                  <li key={k}>
                    <a href={`#${ID_CAMPO[k]}`} className="text-error-texto">
                      {errores[k]}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Trampa para robots: oculta para las personas, también para lectores de pantalla. */}
      <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor="campo-sitio-web">No rellenes este campo</label>
        <input
          ref={trampa}
          id="campo-sitio-web"
          name="sitio_web"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      <fieldset className="space-y-4">
        <legend className={claseLeyenda}>1. ¿Dónde se encuentra el problema? *</legend>
        <div id="ayuda-ubicacion" className="text-tinta-suave">
          <p>Elige una de estas tres formas (no hace falta activar el GPS):</p>
          <ol className="mt-1 list-decimal pl-6">
            <li>Buscar una calle o dirección.</li>
            <li>Seleccionar un punto en el mapa.</li>
            <li>Utilizar mi ubicación actual.</li>
          </ol>
        </div>
        <div className="space-y-2">
          <p className="font-bold text-azul-900" aria-hidden="true">
            Forma 1
          </p>
          <BuscadorDireccion
            alElegir={elegirDireccion}
            idDescripcionExtra={errores.ubicacion ? 'error-ubicacion' : undefined}
          />
        </div>
        <div className="space-y-2">
          <p className="font-bold text-azul-900" aria-hidden="true">
            Forma 2
          </p>
          <p className="font-semibold">Seleccionar un punto en el mapa</p>
          <p id="ayuda-mapa" className="text-sm text-tinta-suave">
            Toca el punto exacto donde se encuentra el problema. También puedes mover el mapa hasta
            que la cruz quede encima y pulsar «Usar el centro del mapa como ubicación». Acerca con
            los botones + y −; el marcador se puede arrastrar para afinar.
          </p>
          <SelectorUbicacion
            alListo={registrarControl}
            alElegir={elegir}
            seleccion={b.lat !== null && b.lng !== null ? { lat: b.lat, lng: b.lng } : null}
            etiqueta="Mapa para seleccionar dónde se encuentra el problema: toca el punto exacto"
            idDescripcion="ayuda-mapa"
          />
          <button
            type="button"
            className="boton boton-secundario"
            onClick={usarCentro}
            disabled={!mapaListo}
          >
            {mapaListo ? 'Usar el centro del mapa como ubicación' : 'Cargando el mapa…'}
          </button>
        </div>
        <div className="space-y-2">
          <p className="font-bold text-azul-900" aria-hidden="true">
            Forma 3
          </p>
          <button
            id="boton-gps"
            type="button"
            className="boton boton-secundario"
            onClick={usarGps}
            aria-describedby={describe('ayuda-gps', errores.ubicacion && 'error-ubicacion')}
          >
            Utilizar mi ubicación actual
          </button>
          <p id="ayuda-gps" className="text-sm text-tinta-suave">
            Solo se usa si lo pides y das permiso en tu teléfono. No es obligatorio.
          </p>
        </div>
        <p role="status" className="font-semibold" data-testid="estado-ubicacion">
          {estadoUbicacion}
        </p>
        {b.lat !== null && b.lng !== null ? (
          <div
            className="rounded-md border-2 border-verde-700 bg-verde-50 p-4"
            data-testid="ubicacion-elegida"
          >
            <p className="font-bold">Ubicación elegida (marcador redondo del mapa)</p>
            <p className="mt-1">
              Coordenadas:{' '}
              <span data-testid="coordenadas">
                {b.lat.toFixed(5)}, {b.lng.toFixed(5)}
              </span>
            </p>
            {cercano ? (
              <p className="mt-1" data-testid="portal-cercano">
                Portal más cercano según el callejero: {cercano.etiqueta} (a unos{' '}
                {Math.max(1, Math.round(cercano.metros))} m).
              </p>
            ) : null}
            <p className="mt-1 text-sm">
              Si no está sobre el problema, toca el punto exacto en el mapa o arrastra el marcador.
            </p>
          </div>
        ) : (
          <p className="text-tinta-suave" data-testid="ubicacion-pendiente">
            Todavía no has elegido la ubicación.
          </p>
        )}
        <MensajeError id="error-ubicacion" texto={errores.ubicacion} />
        <div>
          <label htmlFor="campo-referencia" className="font-semibold">
            Referencia del lugar (opcional)
          </label>
          <Ayuda id="ayuda-referencia">
            Calle, número, comercio o edificio cercano, urbanización…
          </Ayuda>
          <input
            id="campo-referencia"
            className={claseCampo}
            value={b.referenciaLugar}
            maxLength={500}
            autoComplete="off"
            aria-invalid={Boolean(errores.referenciaLugar)}
            aria-describedby={describe(
              'ayuda-referencia',
              errores.referenciaLugar && 'error-referencia',
            )}
            onChange={(e) => actualizar('referenciaLugar', e.target.value)}
          />
          <MensajeError id="error-referencia" texto={errores.referenciaLugar} />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={claseLeyenda}>2. ¿Qué ocurre?</legend>
        <div>
          <label htmlFor="campo-categoria" className="font-semibold">
            ¿Qué dificultad has detectado? *
          </label>
          <select
            id="campo-categoria"
            className={claseCampo}
            value={b.categoria}
            required
            aria-invalid={Boolean(errores.categoria)}
            aria-describedby={describe(errores.categoria && 'error-categoria')}
            onChange={(e) => actualizar('categoria', e.target.value)}
          >
            <option value="">Elige una opción</option>
            {CATEGORIAS.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.nombre}
              </option>
            ))}
          </select>
          <MensajeError id="error-categoria" texto={errores.categoria} />
        </div>
        <div>
          <label htmlFor="campo-titulo" className="font-semibold">
            Título breve *
          </label>
          <Ayuda id="ayuda-titulo">Por ejemplo: «Paso de peatones sin rebaje en la acera».</Ayuda>
          <input
            id="campo-titulo"
            className={claseCampo}
            value={b.titulo}
            maxLength={120}
            required
            autoComplete="off"
            aria-invalid={Boolean(errores.titulo)}
            aria-describedby={describe('ayuda-titulo', errores.titulo && 'error-titulo')}
            onChange={(e) => actualizar('titulo', e.target.value)}
          />
          <MensajeError id="error-titulo" texto={errores.titulo} />
        </div>
        <div>
          <label htmlFor="campo-descripcion" className="font-semibold">
            Cuéntanos qué problema has encontrado *
          </label>
          <Ayuda id="ayuda-descripcion">
            Explica el problema y a quién dificulta el paso. Describe el lugar, no a las personas:
            no incluyas nombres, datos de otras personas ni información sobre tu salud o la de
            nadie.
          </Ayuda>
          <textarea
            id="campo-descripcion"
            className={`${claseCampo} min-h-32`}
            value={b.descripcion}
            maxLength={4000}
            required
            aria-invalid={Boolean(errores.descripcion)}
            aria-describedby={describe(
              'ayuda-descripcion',
              errores.descripcion && 'error-descripcion',
            )}
            onChange={(e) => actualizar('descripcion', e.target.value)}
          />
          <MensajeError id="error-descripcion" texto={errores.descripcion} />
        </div>
        <fieldset>
          <legend className="font-semibold">¿A quién afecta? (opcional)</legend>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {PERFILES.map((p: Perfil, i) => (
              <li key={p} className="flex items-center gap-3">
                <input
                  id={`perfil-${i}`}
                  type="checkbox"
                  className={claseCasilla}
                  checked={b.perfiles.includes(p)}
                  onChange={(e) =>
                    actualizar(
                      'perfiles',
                      e.target.checked ? [...b.perfiles, p] : b.perfiles.filter((x) => x !== p),
                    )
                  }
                />
                <label htmlFor={`perfil-${i}`}>{NOMBRES_PERFILES[p]}</label>
              </li>
            ))}
          </ul>
        </fieldset>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={claseLeyenda}>3. Añade fotografías del problema (opcional)</legend>
        <div>
          <label htmlFor="campo-fotos" className="font-semibold">
            Añadir fotografías desde la cámara o la galería
          </label>
          <Ayuda id="ayuda-fotos">
            Hasta {MAX_FOTOS}. Evita que aparezcan caras o matrículas. Antes de enviarlas, tu
            dispositivo las reduce y elimina sus datos ocultos (como la ubicación GPS). Si no puedes
            aportar fotos, puedes enviar la comunicación igualmente.
          </Ayuda>
          <input
            id="campo-fotos"
            type="file"
            accept="image/*"
            multiple
            disabled={procesandoFotos || fotos.length >= MAX_FOTOS}
            className="mt-2 block min-h-11 w-full text-base file:mr-3 file:min-h-11 file:rounded-md file:border-2 file:border-azul-700 file:bg-blanco file:px-4 file:font-semibold file:text-azul-700"
            aria-describedby={describe('ayuda-fotos', errores.fotos && 'error-fotos')}
            onChange={(e) => {
              void anadirFotos(e.target.files);
              e.target.value = '';
            }}
          />
          <MensajeError id="error-fotos" texto={errores.fotos} />
        </div>
        <p role="status">{procesandoFotos ? 'Preparando las fotografías…' : estadoFotos}</p>
        {fotos.length > 0 ? (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3" aria-label="Fotografías añadidas">
            {fotos.map((f, i) => (
              <li key={f.id} className="rounded-md border border-borde-suave p-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:) */}
                <img
                  src={f.url}
                  alt={`Vista previa de la fotografía ${i + 1}`}
                  className="aspect-square w-full rounded object-cover"
                />
                <button
                  type="button"
                  className="boton boton-secundario mt-2 w-full"
                  onClick={() => quitarFoto(f.id, i + 1)}
                >
                  Quitar <span className="sr-only">la fotografía {i + 1}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={claseLeyenda}>4. Contacto (opcional)</legend>
        <p className="text-tinta-suave">
          Si nos dejas un correo, podremos pedirte aclaraciones. No se publica nunca.
        </p>
        <div>
          <label htmlFor="campo-nombre" className="font-semibold">
            Nombre (opcional)
          </label>
          <input
            id="campo-nombre"
            className={claseCampo}
            value={b.contactoNombre}
            maxLength={120}
            autoComplete="name"
            onChange={(e) => actualizar('contactoNombre', e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="campo-email" className="font-semibold">
            Correo electrónico (opcional)
          </label>
          <input
            id="campo-email"
            type="email"
            inputMode="email"
            className={claseCampo}
            value={b.contactoEmail}
            maxLength={254}
            autoComplete="email"
            aria-invalid={Boolean(errores.contactoEmail)}
            aria-describedby={describe(errores.contactoEmail && 'error-email')}
            onChange={(e) => actualizar('contactoEmail', e.target.value)}
          />
          <MensajeError id="error-email" texto={errores.contactoEmail} />
        </div>
        <div className="flex items-start gap-3">
          <input
            id="campo-consentimiento"
            type="checkbox"
            className={`${claseCasilla} mt-0.5`}
            checked={b.consentimiento}
            aria-invalid={Boolean(errores.consentimiento)}
            aria-describedby={describe(
              'ayuda-consentimiento',
              errores.consentimiento && 'error-consentimiento',
            )}
            onChange={(e) => actualizar('consentimiento', e.target.checked)}
          />
          <label htmlFor="campo-consentimiento">
            Consiento que se guarde mi correo para contactarme sobre esta incidencia.
          </label>
        </div>
        <Ayuda id="ayuda-consentimiento">
          {datosLegales.plazosAprobadosEn
            ? `Plazo de conservación aprobado por ${datosLegales.responsable ?? 'el responsable'}: ${datosLegales.conservacionContactosDias ?? '—'} días después de cerrar la incidencia${datosLegales.borradoAutomaticoActivo ? '' : '; el borrado automático de tu correo aún no está activo'}. `
            : `El plazo de conservación está pendiente de aprobación por ${datosLegales.responsable ?? 'el responsable'}${datosLegales.conservacionContactosDias ? ` (propuesta provisional: ${datosLegales.conservacionContactosDias} días después de cerrar la incidencia)` : ''} y el borrado automático de tu correo aún no está activo. `}
          Puedes retirar tu consentimiento y pedir que se borre tu correo en cualquier momento
          escribiendo a {datosLegales.correoPrivacidad}.
        </Ayuda>
        <MensajeError id="error-consentimiento" texto={errores.consentimiento} />
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={claseLeyenda}>5. Privacidad y envío</legend>
        <div className="rounded-md border border-borde-suave bg-azul-50 p-4">
          <p>
            <strong>Responsable:</strong> {datosLegales.responsable}. <strong>Finalidad:</strong>{' '}
            gestionar y publicar, tras revisarla, la barrera comunicada. Las fotografías y
            descripciones aprobadas se publican; tu correo, nunca. <strong>Derechos:</strong>{' '}
            {datosLegales.correoPrivacidad}.{' '}
            <Link href="/privacidad/">Información completa de privacidad</Link> ·{' '}
            <Link href="/normas/">Normas de publicación</Link>.
          </p>
        </div>
        <div className="flex items-start gap-3">
          <input
            id="campo-privacidad"
            type="checkbox"
            className={`${claseCasilla} mt-0.5`}
            checked={b.aceptaPrivacidad}
            required
            aria-invalid={Boolean(errores.aceptaPrivacidad)}
            aria-describedby={describe(errores.aceptaPrivacidad && 'error-privacidad')}
            onChange={(e) => actualizar('aceptaPrivacidad', e.target.checked)}
          />
          <label htmlFor="campo-privacidad">He leído la información de privacidad. *</label>
        </div>
        <MensajeError id="error-privacidad" texto={errores.aceptaPrivacidad} />
        <button
          type="submit"
          className="boton boton-primario text-lg"
          disabled={enviando || procesandoFotos}
          aria-describedby="estado-envio"
        >
          {enviando ? 'Enviando…' : 'Enviar la comunicación'}
        </button>
        <p id="estado-envio" role="status">
          {enviando ? 'Enviando la comunicación, espera un momento…' : ''}
        </p>
      </fieldset>
    </form>
  );
}
