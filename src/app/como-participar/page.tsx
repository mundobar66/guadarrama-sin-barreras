import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginaProvisional } from '@/components/PaginaProvisional';

export const metadata: Metadata = { title: 'Cómo participar' };

export default function ComoParticipar() {
  return (
    <PaginaProvisional
      titulo="Cómo participar"
      entradilla="Puedes comunicar los problemas de accesibilidad que encuentres en cualquier lugar de Guadarrama, también en las urbanizaciones y los barrios periféricos."
    >
      <p>
        Para <Link href="/comunicar/">comunicar un problema de accesibilidad</Link> no necesitas
        registrarte. Basta con:
      </p>
      <ol className="list-decimal space-y-2 pl-6">
        <li>
          Indicar dónde se encuentra, de una de estas tres formas: buscar una calle o dirección,
          seleccionar un punto en el mapa o utilizar tu ubicación actual. No hace falta activar el
          GPS ni arrastrar nada. Puedes añadir una referencia del lugar.
        </li>
        <li>Indicar qué dificultad has detectado, contarnos el problema y a quién afecta.</li>
        <li>
          Añadir fotografías, si puedes (hasta 6). Evita que aparezcan caras o matrículas. Si no
          puedes aportarlas, puedes enviar la comunicación igualmente.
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
