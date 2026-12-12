'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Ayuda } from '@/components/Ayuda';
import { fechaIso, fechaLegible } from '@/lib/incidencias/formato';
import {
  consultarSeguimiento,
  ErrorSeguimiento,
  INFO_SEGUIMIENTO,
  type ResultadoSeguimiento,
} from '@/lib/seguimiento/consulta';

const claseCampo =
  'mt-1 block min-h-11 w-full rounded-md border-2 border-borde bg-blanco px-3 py-2 font-mono text-base text-tinta';

/** Pausa local tras varios fallos seguidos. El límite real lo aplica el servidor (GS429). */
const FALLOS_ANTES_DE_PAUSA = 3;
const PAUSA_MS = 30_000;

type Estado =
  | { fase: 'inicial' }
  | { fase: 'consultando' }
  | { fase: 'encontrada'; datos: ResultadoSeguimiento }
  | { fase: 'error'; mensaje: string };

export function ConsultaSeguimiento() {
  const [estado, setEstado] = useState<Estado>({ fase: 'inicial' });
  const [pausaHasta, setPausaHasta] = useState(0);
  const [ahora, setAhora] = useState(0);
  const fallos = useRef(0);
  const campo = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  // Al mostrar un resultado o un error, el foco va a su encabezado (lo anuncian los lectores).
  useEffect(() => {
    if (estado.fase === 'encontrada' || estado.fase === 'error') titulo.current?.focus();
  }, [estado]);

  // Cuenta atrás de la pausa local (solo mientras dura).
  useEffect(() => {
    if (pausaHasta <= Date.now()) return;
    const id = setInterval(() => {
      setAhora(Date.now());
      if (Date.now() >= pausaHasta) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [pausaHasta]);

  const segundosPausa = Math.max(0, Math.ceil((pausaHasta - ahora) / 1000));
  const enPausa = pausaHasta > ahora && segundosPausa > 0;

  async function consultar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (estado.fase === 'consultando' || enPausa) return;
    const entrada = campo.current?.value ?? '';
    setEstado({ fase: 'consultando' });
    try {
      const r = await consultarSeguimiento(entrada);
      if (r.tipo === 'encontrada') {
        fallos.current = 0;
        if (campo.current) campo.current.value = ''; // el código no queda en pantalla
        setEstado({ fase: 'encontrada', datos: r.datos });
        return;
      }
      registrarFallo();
      setEstado({
        fase: 'error',
        mensaje:
          'No hemos encontrado ninguna incidencia con ese código. Comprueba que lo has copiado completo, tal como se mostró al enviarla.',
      });
    } catch (err) {
      const conocido = err instanceof ErrorSeguimiento;
      if (!conocido || err.tipo !== 'formato') registrarFallo();
      setEstado({
        fase: 'error',
        mensaje: conocido
          ? err.message
          : 'No se ha podido hacer la consulta en este momento. Inténtalo más tarde.',
      });
    }
  }

  function registrarFallo() {
    fallos.current += 1;
    if (fallos.current >= FALLOS_ANTES_DE_PAUSA) {
      fallos.current = 0;
      const t = Date.now();
      setAhora(t);
      setPausaHasta(t + PAUSA_MS);
    }
  }

  return (
    <div className="space-y-8">
      <form noValidate onSubmit={consultar} className="space-y-4" aria-label="Consultar incidencia">
        <div>
          <div className="fila-etiqueta">
            <label htmlFor="codigo-privado" className="font-semibold">
              Código privado de seguimiento
            </label>
            <Ayuda id="codigo-ayuda" sobre="el código privado">
              Son 26 letras y números. Se mostró una sola vez al enviar la incidencia. Puedes
              pegarlo con o sin espacios. Solo verás el estado y las fechas, nunca tus datos.
            </Ayuda>
          </div>
          {/* Sin atributo «name»: aunque fallara JavaScript, el navegador no puede enviarlo en la URL. */}
          <input
            ref={campo}
            id="codigo-privado"
            type="text"
            inputMode="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={60}
            required
            aria-describedby="codigo-ayuda"
            className={claseCampo}
            data-testid="campo-codigo-privado"
          />
        </div>
        <button
          type="submit"
          className="boton boton-primario"
          disabled={estado.fase === 'consultando' || enPausa}
        >
          {estado.fase === 'consultando' ? 'Consultando…' : 'Consultar incidencia'}
        </button>
        <p role="status" className="min-h-6">
          {estado.fase === 'consultando' ? 'Consultando…' : ''}
          {enPausa
            ? `Por seguridad, espera ${segundosPausa} segundos antes de volver a intentarlo.`
            : ''}
        </p>
      </form>

      {estado.fase === 'error' ? (
        <section
          aria-labelledby="titulo-resultado"
          className="rounded-md border-2 border-error-texto bg-error-fondo p-4 text-error-texto"
          data-testid="seguimiento-error"
        >
          <h2 id="titulo-resultado" ref={titulo} tabIndex={-1} className="text-lg font-bold">
            No se ha podido mostrar el estado
          </h2>
          <p className="mt-2">{estado.mensaje}</p>
        </section>
      ) : null}

      {estado.fase === 'encontrada' ? (
        <section
          aria-labelledby="titulo-resultado"
          className="rounded-md border-2 border-borde bg-blanco p-4"
          data-testid="seguimiento-resultado"
        >
          <h2
            id="titulo-resultado"
            ref={titulo}
            tabIndex={-1}
            className="text-xl font-bold text-azul-900"
          >
            Incidencia {estado.datos.codigoPublico}
          </h2>
          <dl className="mt-3 space-y-3">
            <div>
              <dt className="font-semibold">Estado</dt>
              <dd className="text-lg" data-testid="seguimiento-estado">
                <strong>{INFO_SEGUIMIENTO[estado.datos.estado].nombre}</strong>.{' '}
                {INFO_SEGUIMIENTO[estado.datos.estado].explicacion}
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Recibida el</dt>
              <dd>
                <time dateTime={fechaIso(estado.datos.recibidaEn)}>
                  {fechaLegible(estado.datos.recibidaEn)}
                </time>
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Último cambio</dt>
              <dd>
                <time dateTime={fechaIso(estado.datos.actualizadaEn)}>
                  {fechaLegible(estado.datos.actualizadaEn)}
                </time>
              </dd>
            </div>
            <div>
              <dt className="font-semibold">¿Aparece en el mapa?</dt>
              <dd>{estado.datos.visibleEnElMapa ? 'Sí' : 'No'}</dd>
            </div>
          </dl>
          {estado.datos.visibleEnElMapa ? (
            <p className="mt-4">
              <Link href={`/incidencia/?id=${encodeURIComponent(estado.datos.codigoPublico)}`}>
                Ver la ficha pública de {estado.datos.codigoPublico}
              </Link>
            </p>
          ) : null}
          {estado.datos.estado === 'rechazada' ? (
            <p className="mt-4">
              Consulta las <Link href="/normas/">normas de publicación</Link>. Si crees que es un
              error, puedes volver a comunicarla con más detalles.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
