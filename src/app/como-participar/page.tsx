import type { Metadata } from 'next';
import { PaginaProvisional } from '@/components/PaginaProvisional';

export const metadata: Metadata = { title: 'Cómo participar' };

export default function ComoParticipar() {
  return (
    <PaginaProvisional
      titulo="Cómo participar"
      entradilla="Pronto podrás comunicar las barreras que encuentres en tu día a día."
    >
      <p>Para comunicar una barrera bastará con:</p>
      <ol className="list-decimal space-y-2 pl-6">
        <li>Indicar dónde está: en el mapa, con tu ubicación o describiendo el lugar.</li>
        <li>Elegir el tipo de barrera y describirla.</li>
        <li>
          Añadir fotografías. Si no puedes aportarlas, habrá una alternativa para comunicar la
          incidencia igualmente.
        </li>
      </ol>
      <p>
        Recibirás un código privado para consultar el estado de tu comunicación. Ese código es
        personal: no lo compartas.
      </p>
    </PaginaProvisional>
  );
}
