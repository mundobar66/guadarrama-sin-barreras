'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { navegacionPrincipal } from '@/config/site';
import { esRutaActual } from '@/lib/rutas';

/**
 * Navegación principal adaptable.
 * - Escritorio (≥ md): lista horizontal siempre visible.
 * - Móvil: botón "Menú" de tipo divulgación (aria-expanded / aria-controls).
 *   Se cierra con Escape (devolviendo el foco al botón) y al cambiar de página.
 */
export function NavegacionPrincipal() {
  const rutaActual = usePathname();
  const [abierto, setAbierto] = useState(false);
  const idLista = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const [rutaPrevia, setRutaPrevia] = useState(rutaActual);

  if (rutaPrevia !== rutaActual) {
    setRutaPrevia(rutaActual);
    setAbierto(false);
  }

  const cerrar = useCallback(() => {
    setAbierto(false);
    boton.current?.focus();
  }, []);

  useEffect(() => {
    if (!abierto) return;
    const alPulsarTecla = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') cerrar();
    };
    document.addEventListener('keydown', alPulsarTecla);
    return () => document.removeEventListener('keydown', alPulsarTecla);
  }, [abierto, cerrar]);

  return (
    <nav aria-label="Principal" className="xl:ml-auto">
      <button
        ref={boton}
        type="button"
        aria-expanded={abierto}
        aria-controls={idLista}
        onClick={() => setAbierto((valor) => !valor)}
        className="boton boton-secundario px-3 xl:hidden"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          {abierto ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
        Menú
      </button>

      <ul
        id={idLista}
        className={`${abierto ? 'flex' : 'hidden'} absolute inset-x-0 top-full z-40 flex-col gap-1 border-b-2 border-borde-suave bg-blanco p-4 shadow-md xl:static xl:flex xl:flex-row xl:flex-wrap xl:justify-end xl:gap-2 xl:border-0 xl:p-0 xl:shadow-none`}
      >
        {navegacionPrincipal.map(({ href, texto }) => {
          const actual = esRutaActual(href, rutaActual);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={actual ? 'page' : undefined}
                className={`flex min-h-11 items-center rounded-md px-3 py-2 font-semibold no-underline hover:bg-azul-50 hover:underline ${
                  actual
                    ? 'bg-azul-50 text-azul-900 underline decoration-[0.15em] underline-offset-[0.35em]'
                    : 'text-azul-700'
                }`}
              >
                {texto}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
