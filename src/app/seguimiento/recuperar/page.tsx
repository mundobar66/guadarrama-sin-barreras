import type { Metadata } from 'next';
import Link from 'next/link';
import { RecuperarIncidencias } from '@/components/seguimiento/RecuperarIncidencias';
import { conexionDatos } from '@/config/datos';
import { recuperacionActivada } from '@/config/seguimiento';

export const metadata: Metadata = {
  title: 'Recuperar mis incidencias',
  robots: { index: false },
  referrer: 'no-referrer',
};

export default function Recuperar() {
  const disponible = recuperacionActivada && conexionDatos.configurada;
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Recuperar mis incidencias</h1>
      {disponible ? (
        <>
          <p className="texto-legible mt-4 text-lg">
            Te enviamos por correo un enlace para ver todas tus incidencias, sin el código privado.
          </p>
          <div className="texto-legible mt-8">
            <RecuperarIncidencias />
          </div>
        </>
      ) : (
        <p
          className="texto-legible mt-6 rounded-md border-l-4 border-aviso-borde bg-aviso-fondo p-4 text-aviso-texto"
          data-testid="recuperacion-no-disponible"
        >
          La recuperación por correo no está disponible. Usa el código privado que recibiste al
          enviar la incidencia.
        </p>
      )}
      <div className="texto-legible mt-10 flex flex-wrap gap-3">
        <Link href="/seguimiento/" className="boton boton-secundario">
          Consultar con el código
        </Link>
      </div>
    </div>
  );
}
