import type { Metadata } from 'next';
import Link from 'next/link';
import { ConsultaSeguimiento } from '@/components/seguimiento/ConsultaSeguimiento';
import { conexionDatos } from '@/config/datos';

export const metadata: Metadata = {
  title: 'Consultar mi incidencia',
  // La página no contiene datos, pero no aporta nada a los buscadores.
  robots: { index: false },
};

export default function Seguimiento() {
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Consultar mi incidencia</h1>
      <div className="texto-legible mt-4 space-y-4 text-lg">
        <p>
          Escribe el código privado de seguimiento que recibiste al{' '}
          <Link href="/comunicar/">comunicar un problema de accesibilidad</Link> para ver en qué
          estado está.
        </p>
        <p>
          Solo verás el estado y las fechas: nunca se muestran tu nombre, tu correo ni la
          descripción. El código es personal; no lo compartas. Si lo has perdido no se puede
          recuperar, pero las incidencias publicadas se pueden consultar en el mapa con su código
          público.
        </p>
      </div>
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
    </div>
  );
}
