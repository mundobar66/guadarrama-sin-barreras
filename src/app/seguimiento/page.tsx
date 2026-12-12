import type { Metadata } from 'next';
import Link from 'next/link';
import { ConsultaSeguimiento } from '@/components/seguimiento/ConsultaSeguimiento';
import { conexionDatos } from '@/config/datos';
import { recuperacionActivada } from '@/config/seguimiento';

export const metadata: Metadata = {
  title: 'Consultar mi incidencia',
  // La página no contiene datos, pero no aporta nada a los buscadores.
  robots: { index: false },
};

export default function Seguimiento() {
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Consultar mi incidencia</h1>
      <p className="texto-legible mt-4 text-lg">
        Escribe el código privado que recibiste al enviar la comunicación.
      </p>
      <div className="texto-legible mt-8">
        {conexionDatos.configurada ? (
          <ConsultaSeguimiento />
        ) : (
          <p
            className="rounded-md border-l-4 border-aviso-borde bg-aviso-fondo p-4 text-aviso-texto"
            data-testid="seguimiento-no-disponible"
          >
            La consulta todavía no está disponible. Inténtalo más tarde.
          </p>
        )}
      </div>
      <div className="texto-legible mt-10 flex flex-wrap gap-3" data-testid="acciones-seguimiento">
        {recuperacionActivada ? (
          <Link href="/seguimiento/recuperar/" className="boton boton-secundario">
            Recuperar mis incidencias
          </Link>
        ) : null}
        <Link href="/comunicar/" className="boton boton-secundario">
          Comunicar un problema
        </Link>
      </div>
    </div>
  );
}
