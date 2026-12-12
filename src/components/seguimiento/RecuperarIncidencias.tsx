'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Ayuda } from '@/components/Ayuda';
import { Turnstile } from '@/components/Turnstile';
import { turnstileActivado } from '@/config/turnstile';
import { fechaIso, fechaLegible } from '@/lib/incidencias/formato';
import { INFO_SEGUIMIENTO, type ResultadoSeguimiento } from '@/lib/seguimiento/consulta';
import {
  consultarRecuperacion,
  correoValido,
  ErrorRecuperacion,
  solicitarRecuperacion,
  testigoDelFragmento,
} from '@/lib/seguimiento/recuperacion';

const claseCampo =
  'mt-1 block min-h-11 w-full rounded-md border-2 border-borde bg-blanco px-3 py-2 text-base text-tinta';

type Estado =
  | { fase: 'inicial' }
  | { fase: 'enviando' }
  | { fase: 'solicitada'; mensaje: string }
  | { fase: 'consultando' }
  | { fase: 'lista'; incidencias: ResultadoSeguimiento[] }
  | { fase: 'error'; mensaje: string };

const mensajeDe = (e: unknown) =>
  e instanceof ErrorRecuperacion ? e.message : 'Ha ocurrido un error. Inténtalo más tarde.';

export function RecuperarIncidencias() {
  const [estado, setEstado] = useState<Estado>({ fase: 'inicial' });
  const [email, setEmail] = useState('');
  const [errorCampo, setErrorCampo] = useState<string | null>(null);
  const trampa = useRef<HTMLInputElement>(null);
  const [testigoTurnstile, setTestigoTurnstile] = useState<string | null>(null);
  const [reinicioTurnstile, setReinicioTurnstile] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  const campo = useRef<HTMLInputElement>(null);

  // Enlace del correo: el testigo va en el fragmento. Se quita de la barra de direcciones (y del
  // historial) antes de usarlo, y la consulta se hace directamente.
  useEffect(() => {
    if (!window.location.hash) return;
    const testigo = testigoDelFragmento(window.location.hash) ?? '';
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    // Un testigo mal formado lo rechaza consultarRecuperacion sin llamar al servidor.
    Promise.resolve()
      .then(() => {
        setEstado({ fase: 'consultando' });
        return consultarRecuperacion(testigo);
      })
      .then(
        (incidencias) => setEstado({ fase: 'lista', incidencias }),
        (e) => setEstado({ fase: 'error', mensaje: mensajeDe(e) }),
      );
  }, []);

  useEffect(() => {
    if (estado.fase === 'lista' || estado.fase === 'error' || estado.fase === 'solicitada') {
      titulo.current?.focus();
    }
  }, [estado.fase]);

  async function solicitar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (estado.fase === 'enviando') return;
    if (!correoValido(email)) {
      setErrorCampo('Escribe una dirección de correo válida, como nombre@ejemplo.es.');
      campo.current?.focus();
      return;
    }
    if (turnstileActivado && !testigoTurnstile) {
      setErrorCampo(
        'Espera a que termine la comprobación de seguridad y vuelve a pulsar el botón.',
      );
      return;
    }
    setErrorCampo(null);
    setEstado({ fase: 'enviando' });
    try {
      const mensaje = await solicitarRecuperacion(
        email,
        trampa.current?.value ?? '',
        {},
        testigoTurnstile,
      );
      setEmail('');
      setEstado({ fase: 'solicitada', mensaje });
    } catch (err) {
      setEstado({ fase: 'error', mensaje: mensajeDe(err) });
    } finally {
      if (turnstileActivado) setReinicioTurnstile((n) => n + 1);
    }
  }

  if (estado.fase === 'consultando') {
    return (
      <p role="status" data-testid="recuperacion-consultando">
        Consultando tus incidencias…
      </p>
    );
  }

  if (estado.fase === 'lista') {
    return (
      <section aria-labelledby="titulo-recuperacion" data-testid="recuperacion-lista">
        <h2
          id="titulo-recuperacion"
          ref={titulo}
          tabIndex={-1}
          className="text-xl font-bold text-azul-900"
        >
          {estado.incidencias.length === 1
            ? 'Tu incidencia'
            : `Tus ${estado.incidencias.length} incidencias`}
        </h2>
        <ul className="mt-4 space-y-4">
          {estado.incidencias.map((i) => (
            <li key={i.codigoPublico} className="rounded-md border-2 border-borde bg-blanco p-4">
              <h3 className="text-lg font-bold">Incidencia {i.codigoPublico}</h3>
              <p className="mt-1">
                <strong>{INFO_SEGUIMIENTO[i.estado].nombre}</strong>.{' '}
                {INFO_SEGUIMIENTO[i.estado].explicacion}
              </p>
              <p className="mt-1 text-sm">
                Recibida el{' '}
                <time dateTime={fechaIso(i.recibidaEn)}>{fechaLegible(i.recibidaEn)}</time>. Último
                cambio:{' '}
                <time dateTime={fechaIso(i.actualizadaEn)}>{fechaLegible(i.actualizadaEn)}</time>.
              </p>
              {i.visibleEnElMapa ? (
                <p className="mt-3">
                  <Link
                    href={`/incidencia/?id=${encodeURIComponent(i.codigoPublico)}`}
                    className="boton boton-secundario"
                  >
                    Ver la ficha de {i.codigoPublico}
                  </Link>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm">
          Por seguridad, el enlace deja de funcionar a los 30 minutos de enviarlo.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {estado.fase === 'solicitada' || estado.fase === 'error' ? (
        <section
          aria-labelledby="titulo-recuperacion"
          className={
            estado.fase === 'error'
              ? 'rounded-md border-2 border-error-texto bg-error-fondo p-4 text-error-texto'
              : 'rounded-md border-2 border-borde bg-blanco p-4'
          }
          data-testid={estado.fase === 'error' ? 'recuperacion-error' : 'recuperacion-solicitada'}
        >
          <h2 id="titulo-recuperacion" ref={titulo} tabIndex={-1} className="text-lg font-bold">
            {estado.fase === 'error' ? 'No se ha podido completar' : 'Solicitud recibida'}
          </h2>
          <p className="mt-2">{estado.mensaje}</p>
        </section>
      ) : null}

      <form
        noValidate
        onSubmit={solicitar}
        className="space-y-4"
        aria-label="Recuperar mis incidencias"
      >
        <div>
          <div className="fila-etiqueta">
            <label htmlFor="email-recuperacion" className="font-semibold">
              Tu correo electrónico
            </label>
            <Ayuda id="ayuda-email-recuperacion" sobre="la recuperación por correo">
              Usa el mismo correo que dejaste al comunicar la incidencia. Te enviaremos un enlace
              válido durante 30 minutos para ver el estado de todas tus incidencias. Por seguridad,
              no te diremos si ese correo tiene incidencias.
            </Ayuda>
          </div>
          <input
            ref={campo}
            id="email-recuperacion"
            type="email"
            autoComplete="email"
            inputMode="email"
            maxLength={254}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={errorCampo ? true : undefined}
            aria-describedby={
              errorCampo
                ? 'error-email-recuperacion ayuda-email-recuperacion'
                : 'ayuda-email-recuperacion'
            }
            className={claseCampo}
            data-testid="campo-email-recuperacion"
          />
          {errorCampo ? (
            <p id="error-email-recuperacion" className="mt-1 font-semibold text-error-texto">
              {errorCampo}
            </p>
          ) : null}
        </div>
        {/* Trampa para robots: oculta para las personas y para los lectores de pantalla. */}
        <div className="hidden" aria-hidden="true">
          <label htmlFor="sitio-web-recuperacion">No rellenes este campo</label>
          <input
            ref={trampa}
            id="sitio-web-recuperacion"
            type="text"
            tabIndex={-1}
            autoComplete="off"
          />
        </div>
        {turnstileActivado ? (
          <Turnstile onTestigo={setTestigoTurnstile} reinicio={reinicioTurnstile} />
        ) : null}
        <button
          type="submit"
          className="boton boton-primario"
          disabled={estado.fase === 'enviando'}
        >
          {estado.fase === 'enviando' ? 'Enviando…' : 'Enviarme el enlace'}
        </button>
        <p role="status" className="min-h-6">
          {estado.fase === 'enviando' ? 'Enviando…' : ''}
        </p>
      </form>
    </div>
  );
}
