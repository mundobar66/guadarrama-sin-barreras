import Link from 'next/link';
import { RedireccionEnlaceAcceso } from '@/components/gestion/RedireccionEnlaceAcceso';
import { ExploradorIncidencias } from '@/components/incidencias/ExploradorIncidencias';
import { sitio } from '@/config/site';

const pasos = [
  {
    titulo: 'Detectar',
    texto: 'Los vecinos comunican las barreras que encuentran.',
  },
  {
    titulo: 'Documentar',
    texto: 'Cada comunicación se revisa antes de publicarse en el mapa.',
  },
  {
    titulo: 'Solucionar',
    texto: 'Se trasladan al Ayuntamiento y se sigue su evolución.',
  },
] as const;

export default function Inicio() {
  return (
    <>
      <RedireccionEnlaceAcceso />
      <div className="bg-verde-50">
        <div className="contenedor py-10 md:py-14">
          <h1 className="text-3xl font-bold text-azul-900 md:text-5xl">{sitio.nombre}</h1>
          <p className="mt-3 text-xl font-semibold text-verde-700 md:text-2xl">
            <span className="sr-only">Lema: </span>
            {sitio.lema.join(' · ')}
          </p>
          <p className="texto-legible mt-4 text-lg">
            Barreras de accesibilidad de Guadarrama: localízalas, comunícalas y sigue su solución.
          </p>
          <div className="mt-6 flex flex-wrap gap-3" data-testid="acciones-portada">
            <Link href="/comunicar/" className="boton boton-primario text-lg">
              Comunicar un problema
            </Link>
            <Link href="/seguimiento/" className="boton boton-secundario text-lg">
              Consultar mi incidencia
            </Link>
          </div>
        </div>
      </div>

      <div className="contenedor py-8 md:py-10">
        <ExploradorIncidencias />
      </div>

      <section aria-labelledby="titulo-como-funciona" className="contenedor pb-12 md:pb-16">
        <h2 id="titulo-como-funciona" className="text-2xl font-bold text-azul-900 md:text-3xl">
          Cómo funciona
        </h2>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {pasos.map((paso, indice) => (
            <li key={paso.titulo} className="rounded-xl border border-borde-suave bg-blanco p-6">
              <p className="text-sm font-semibold text-verde-700" aria-hidden="true">
                Paso {indice + 1}
              </p>
              <h3 className="mt-1 text-xl font-bold text-azul-900">
                <span className="sr-only">Paso {indice + 1}: </span>
                {paso.titulo}
              </h3>
              <p className="mt-2">{paso.texto}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
