import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginaProvisional } from '@/components/PaginaProvisional';

export const metadata: Metadata = { title: 'Cómo participar' };

export default function ComoParticipar() {
  return (
    <PaginaProvisional
      titulo="Cómo participar"
      entradilla="Puedes comunicar las barreras que encuentres en cualquier lugar de Guadarrama, también en las urbanizaciones y los barrios periféricos."
    >
      <p>
        Para <Link href="/comunicar/">comunicar una barrera</Link> no necesitas registrarte. Basta
        con:
      </p>
      <ol className="list-decimal space-y-2 pl-6">
        <li>
          Indicar dónde está: con tu ubicación actual o moviendo el mapa, sin necesidad de
          arrastrar. Puedes añadir una referencia del lugar.
        </li>
        <li>Elegir el tipo de barrera, describirla e indicar a quién afecta.</li>
        <li>
          Añadir fotografías, si puedes (hasta 6). Evita que aparezcan caras o matrículas. Si no
          puedes aportarlas, puedes enviar la incidencia igualmente.
        </li>
        <li>Dejar un correo, si quieres que te contactemos. Es opcional y no se publica.</li>
      </ol>
      <p>
        El equipo de moderación revisa cada comunicación antes de publicarla en el mapa, según las{' '}
        <Link href="/normas/">normas de publicación</Link>.
      </p>
      <p>
        Al enviarla recibirás un código público y un código privado de seguimiento. El código
        privado solo se muestra una vez y es personal: guárdalo y no lo compartas. Con él puedes{' '}
        <Link href="/seguimiento/">consultar el estado de tu incidencia</Link>.
      </p>
    </PaginaProvisional>
  );
}
