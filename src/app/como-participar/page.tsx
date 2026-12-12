import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginaProvisional } from '@/components/PaginaProvisional';

export const metadata: Metadata = { title: 'Cómo participar' };

export default function ComoParticipar() {
  return (
    <PaginaProvisional
      titulo="Cómo participar"
      entradilla="Comunica las barreras que encuentres en cualquier lugar de Guadarrama. No necesitas registrarte."
    >
      <ol className="list-decimal space-y-2 pl-6">
        <li>Indica dónde está: busca la calle, toca en el mapa o usa tu ubicación.</li>
        <li>Cuéntanos qué ocurre y a quién afecta.</li>
        <li>Añade fotos si puedes (hasta 6), sin caras ni matrículas.</li>
        <li>Deja tu correo si quieres. Es voluntario y nunca se publica.</li>
      </ol>
      <p>
        Revisamos cada comunicación antes de publicarla. Al enviarla recibirás un código privado
        para consultar su estado: guárdalo, solo se muestra una vez.
      </p>
      <div className="flex flex-wrap gap-3 pt-2">
        <Link href="/comunicar/" className="boton boton-primario">
          Comunicar un problema
        </Link>
        <Link href="/normas/" className="boton boton-secundario">
          Normas de publicación
        </Link>
      </div>
    </PaginaProvisional>
  );
}
