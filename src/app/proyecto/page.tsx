import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginaProvisional } from '@/components/PaginaProvisional';
import { sitio } from '@/config/site';

export const metadata: Metadata = { title: 'El proyecto' };

export default function Proyecto() {
  return (
    <PaginaProvisional
      titulo="El proyecto"
      entradilla={`Una iniciativa de ${sitio.promotor} para detectar, documentar y ayudar a solucionar las barreras de accesibilidad de Guadarrama.`}
    >
      <ul className="list-disc space-y-2 pl-6">
        <li>Todo el término municipal, también urbanizaciones y barrios periféricos.</li>
        <li>
          Para personas con discapacidad física, visual, auditiva o cognitiva, con movilidad
          reducida, personas mayores y familias con carritos infantiles.
        </li>
        <li>
          Cada comunicación se revisa antes de publicarse, según las{' '}
          <Link href="/normas/">normas de publicación</Link>.
        </li>
        <li>
          {sitio.promotor} no es el Ayuntamiento ni sustituye a sus canales oficiales. Sus
          actuaciones se distinguen de las acreditadas por el Ayuntamiento, y una incidencia solo se
          marca como solucionada cuando se ha comprobado.
        </li>
      </ul>
      <div className="flex flex-wrap gap-3 pt-2">
        <Link href="/comunicar/" className="boton boton-primario">
          Comunicar un problema
        </Link>
        <Link href="/seguimiento/" className="boton boton-secundario">
          Consultar mi incidencia
        </Link>
      </div>
    </PaginaProvisional>
  );
}
