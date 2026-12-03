import Link from 'next/link';
import { sitio } from '@/config/site';

export function Pie() {
  return (
    <footer className="zona-oscura mt-auto bg-azul-900 text-blanco">
      <div className="contenedor grid gap-8 py-10 md:grid-cols-3">
        <div>
          <p className="text-lg font-bold">{sitio.nombre}</p>
          <p className="mt-2 text-sm">
            Una iniciativa de {sitio.promotor} ({sitio.promotorSiglas}).
          </p>
        </div>

        <nav aria-label="Pie de página">
          <h2 className="text-base font-bold">Información</h2>
          <ul className="mt-2 text-sm">
            <li>
              <Link
                href="/proyecto/"
                className="inline-flex min-h-8 items-center text-blanco hover:text-blanco"
              >
                El proyecto
              </Link>
            </li>
            <li>
              <Link
                href="/accesibilidad/"
                className="inline-flex min-h-8 items-center text-blanco hover:text-blanco"
              >
                Accesibilidad
              </Link>
            </li>
          </ul>
        </nav>

        <div className="text-sm">
          <h2 className="text-base font-bold">Estado</h2>
          <p className="mt-2">
            Versión en desarrollo {sitio.version} · Fase {sitio.fase}.
          </p>
          <p className="mt-2">
            El aviso legal y la política de privacidad se publicarán con los datos que facilite{' '}
            {sitio.promotorSiglas}.
          </p>
        </div>
      </div>
    </footer>
  );
}
