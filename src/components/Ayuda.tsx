'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Ayuda desplegable «?» junto a un campo o un título.
 *
 * - Se abre y cierra al pulsar el botón, con el ratón, el dedo o el teclado (Intro o Espacio).
 * - Con ratón, también se abre al situar el cursor encima y se cierra al apartarlo, salvo que se
 *   haya abierto pulsando (WCAG 1.4.13: se puede descartar con Esc, se puede recorrer y no desaparece sola).
 * - El texto queda en el documento aunque esté plegado: el campo puede seguir citándolo con
 *   `aria-describedby={id}`, de modo que los lectores de pantalla lo anuncian siempre.
 * - Se despliega debajo, en el flujo de la página (no tapa otros controles ni necesita
 *   posicionamiento). En un contenedor `flex flex-wrap`, ocupa una línea propia.
 */
export function Ayuda({
  id,
  sobre,
  children,
}: {
  /** Identificador del texto de ayuda (para `aria-describedby` del campo). */
  id: string;
  /** Qué explica, para el nombre accesible del botón: «Ayuda: <sobre>». */
  sobre: string;
  children: ReactNode;
}) {
  const [abierta, setAbierta] = useState(false);
  const [fijada, setFijada] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierta) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierta(false);
        setFijada(false);
        if (document.activeElement && document.activeElement !== document.body) {
          boton.current?.focus();
        }
      }
    };
    document.addEventListener('keydown', alPulsar);
    return () => document.removeEventListener('keydown', alPulsar);
  }, [abierta]);

  return (
    <>
      <button
        ref={boton}
        type="button"
        className="boton-ayuda"
        aria-expanded={abierta}
        aria-controls={id}
        data-testid={`boton-${id}`}
        onClick={() => {
          const nueva = !(abierta && fijada);
          setAbierta(nueva);
          setFijada(nueva);
        }}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse' && !abierta) setAbierta(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse' && !fijada) setAbierta(false);
        }}
      >
        <span aria-hidden="true">?</span>
        <span className="sr-only">Ayuda: {sobre}</span>
      </button>
      <span
        id={id}
        className={abierta ? 'panel-ayuda' : 'hidden'}
        data-testid={id}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') setAbierta(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse' && !fijada) setAbierta(false);
        }}
      >
        {children}
      </span>
    </>
  );
}
