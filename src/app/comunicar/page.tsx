import type { Metadata } from 'next';
import { FormularioIncidencia } from '@/components/comunicar/FormularioIncidencia';
import { conexionDatos } from '@/config/datos';
import { legalConfirmado } from '@/config/legal';

export const metadata: Metadata = { title: 'Comunicar una barrera' };

export default function Comunicar() {
  const disponible = conexionDatos.configurada && legalConfirmado();
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Comunicar una barrera</h1>
      <p className="texto-legible mt-4 text-lg">
        Cuéntanos dónde está y qué ocurre. No necesitas registrarte. Revisaremos tu comunicación
        antes de publicarla en el mapa.
      </p>
      <div className="texto-legible mt-8">
        {disponible ? (
          <FormularioIncidencia />
        ) : (
          <p
            className="rounded-md border-l-4 border-aviso-borde bg-aviso-fondo p-4 text-aviso-texto"
            data-testid="comunicar-no-disponible"
          >
            <strong>Próxima activación.</strong> Estamos terminando de poner en marcha la recepción
            de incidencias. Muy pronto podrás comunicar aquí las barreras que encuentres. Mientras
            tanto, puedes consultar el mapa.
          </p>
        )}
      </div>
    </div>
  );
}
