import Link from 'next/link';
import { RedireccionEnlaceAcceso } from '@/components/gestion/RedireccionEnlaceAcceso';
import { ExploradorIncidencias } from '@/components/incidencias/ExploradorIncidencias';
import { sitio } from '@/config/site';

const pasos = [
  {
    titulo: 'Detectar',
    texto:
      'Los vecinos señalan los problemas de accesibilidad que encuentran: aceras, bordillos, escalones, rampas, accesos o pasos de peatones.',
  },
  {
    titulo: 'Documentar',
    texto:
      'Cada incidencia se revisa antes de publicarse y se documenta con su ubicación, su descripción y fotografías.',
  },
  {
    titulo: 'Solucionar',
    texto:
      'Las incidencias se trasladan al Ayuntamiento y se sigue su evolución hasta que se compruebe que están resueltas.',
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
            Una plataforma ciudadana para localizar y dar seguimiento a las barreras de
            accesibilidad de Guadarrama, pensada para personas con discapacidad física, visual,
            auditiva o cognitiva, con movilidad reducida, personas mayores y familias con carritos
            infantiles.
          </p>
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
        <p className="texto-legible mt-8 rounded-md border-l-4 border-azul-700 bg-azul-50 p-4">
          ¿Has encontrado un problema de accesibilidad?{' '}
          <Link href="/comunicar/">Comunícalo con el formulario</Link>. Cada comunicación se revisa
          antes de publicarse en el mapa.
        </p>
      </section>
    </>
  );
}
