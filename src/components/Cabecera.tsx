import Link from 'next/link';
import { lemaTexto, sitio } from '@/config/site';
import { LogoVXG } from './LogoVXG';
import { NavegacionPrincipal } from './NavegacionPrincipal';

export function Cabecera() {
  return (
    <header className="relative border-b border-borde-suave bg-blanco">
      <div className="contenedor flex items-center gap-3 py-3 xl:gap-6">
        <Link
          href="/"
          className="flex min-w-0 flex-1 items-center gap-3 text-tinta no-underline hover:text-tinta xl:flex-none"
        >
          <LogoVXG className="w-[52px] sm:w-16" />
          <span className="flex min-w-0 flex-col">
            <span className="text-base leading-tight font-bold [overflow-wrap:normal] text-azul-900 min-[360px]:text-lg sm:text-xl">
              {sitio.nombre}
            </span>
            <span className="hidden text-sm leading-tight text-verde-700 sm:block">
              {lemaTexto}
            </span>
          </span>
        </Link>
        <div className="shrink-0 xl:ml-auto xl:min-w-0 xl:shrink">
          <NavegacionPrincipal />
        </div>
      </div>
    </header>
  );
}
