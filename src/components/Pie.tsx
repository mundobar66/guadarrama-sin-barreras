import Link from 'next/link';
import { navegacionPie, sitio } from '@/config/site';
import { LogoVXG } from './LogoVXG';

export function Pie() {
  return (
    <footer className="zona-oscura mt-auto bg-azul-900 text-blanco">
      <div className="contenedor grid gap-8 py-10 md:grid-cols-3">
        <div>
          <span className="inline-block rounded-lg bg-blanco p-2">
            <LogoVXG className="w-24" alt={`Logotipo de ${sitio.promotor}`} />
          </span>
          <p className="mt-3 text-lg font-bold">{sitio.nombre}</p>
          <p className="mt-2 text-sm">
            Una iniciativa de {sitio.promotor} ({sitio.promotorSiglas}).
          </p>
        </div>

        <nav aria-label="Pie de página">
          <h2 className="text-base font-bold">Información</h2>
          <ul className="mt-2 text-sm">
            {navegacionPie.map(({ href, texto }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="inline-flex min-h-8 items-center text-blanco hover:text-blanco"
                >
                  {texto}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="text-sm">
          <h2 className="text-base font-bold">Estado</h2>
          <p className="mt-2">
            {sitio.enDesarrollo
              ? `Versión en desarrollo ${sitio.version} · Fase ${sitio.fase}.`
              : `Versión ${sitio.version}.`}
          </p>
        </div>
      </div>
    </footer>
  );
}
