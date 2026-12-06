import type { Metadata } from 'next';
import Link from 'next/link';
import { FormularioIncidencia } from '@/components/comunicar/FormularioIncidencia';
import { conexionDatos } from '@/config/datos';
import { legalConfirmado } from '@/config/legal';

export const metadata: Metadata = { title: 'Comunicar un problema de accesibilidad' };

export default function Comunicar() {
  const disponible = conexionDatos.configurada && legalConfirmado();
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">
        Comunicar un problema de accesibilidad
      </h1>
      <div className="texto-legible mt-4 space-y-3 text-lg">
        <p>
          ¿Has encontrado una acera inaccesible, un bordillo demasiado alto, una rampa inadecuada,
          un paso de peatones peligroso o cualquier otro obstáculo que dificulte la accesibilidad?
        </p>
        <p>Ayúdanos a identificarlo y mejorar la accesibilidad de Guadarrama.</p>
        <p>No necesitas registrarte. Revisaremos tu comunicación antes de publicarla en el mapa.</p>
      </div>
      <div className="texto-legible mt-8">
        {disponible ? (
          <FormularioIncidencia />
        ) : (
          <p
            className="rounded-md border-l-4 border-aviso-borde bg-aviso-fondo p-4 text-aviso-texto"
            data-testid="comunicar-no-disponible"
          >
            <strong>Recepción temporalmente cerrada.</strong> Vecinos por Guadarrama está
            completando la información de protección de datos necesaria para recibir incidencias. En
            cuanto esté lista, podrás comunicar aquí los problemas de accesibilidad que encuentres.
            Mientras tanto puedes consultar el <Link href="/">mapa</Link> y, si ya enviaste una
            incidencia, <Link href="/seguimiento/">consultar su estado</Link>.
          </p>
        )}
      </div>
    </div>
  );
}
