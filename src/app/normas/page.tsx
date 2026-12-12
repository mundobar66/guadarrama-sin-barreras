import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginaProvisional } from '@/components/PaginaProvisional';
import { sitio } from '@/config/site';

export const metadata: Metadata = { title: 'Normas de publicación' };

const claseH2 = 'text-2xl font-bold text-azul-900';

export default function Normas() {
  return (
    <PaginaProvisional
      titulo="Normas de publicación y moderación"
      entradilla="Revisamos cada comunicación antes de publicarla en el mapa."
    >
      <h2 className={claseH2}>Qué se publica</h2>
      <p>
        Barreras de accesibilidad de todo el término municipal, con su ubicación, descripción,
        estado y las fotografías aprobadas.
      </p>

      <h2 className={claseH2}>Qué no se publica</h2>
      <ul className="list-disc space-y-2 pl-6">
        <li>Datos personales. Tus datos de contacto no se publican nunca.</li>
        <li>Información sobre la salud o la discapacidad de personas concretas.</li>
        <li>Fotografías con caras reconocibles o matrículas.</li>
        <li>Insultos, acusaciones a personas concretas, contenido ofensivo o publicidad.</li>
        <li>
          Lo que no sea una barrera de accesibilidad real. Las repetidas se unen a la existente.
        </li>
      </ul>

      <h2 className={claseH2}>No somos el Ayuntamiento</h2>
      <p>
        Es una iniciativa ciudadana de {sitio.promotor}. No sustituye los canales oficiales del
        Ayuntamiento de Guadarrama. <strong>Si hay un peligro inmediato, llama al 112.</strong>
      </p>

      <details className="desplegable" data-testid="desplegable-actuaciones">
        <summary>
          <h2 className="inline text-xl font-bold text-azul-900">Moderación y actuaciones</h2>
        </summary>
        <ul className="mt-3 list-disc space-y-2 pl-6">
          <li>
            El equipo de moderación puede corregir el texto, publicar sin alguna foto o rechazar la
            comunicación.
          </li>
          <li>
            Se distinguen las <strong>actuaciones de {sitio.promotorSiglas}</strong> (documentar o
            comunicar la barrera) de las <strong>actuaciones acreditadas del Ayuntamiento</strong>,
            que solo se registran con constancia.
          </li>
          <li>
            Una incidencia solo figura como «solucionada» cuando se ha comprobado que la barrera ha
            desaparecido.
          </li>
        </ul>
      </details>

      <h2 className={claseH2}>Retirada</h2>
      <p>
        Si algo se publicó por error, pide su retirada con el código público de la incidencia,
        escribiendo al contacto de la <Link href="/privacidad/">información de privacidad</Link>.
      </p>
    </PaginaProvisional>
  );
}
