import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginaProvisional } from '@/components/PaginaProvisional';
import { sitio } from '@/config/site';

export const metadata: Metadata = { title: 'El proyecto' };

export default function Proyecto() {
  return (
    <PaginaProvisional
      titulo="El proyecto"
      entradilla={`${sitio.nombre} es una iniciativa de ${sitio.promotor} para detectar, documentar y ayudar a solucionar las barreras de accesibilidad del municipio.`}
    >
      <p>
        La plataforma abarca todo el término municipal de Guadarrama, incluidas las urbanizaciones y
        los barrios periféricos.
      </p>
      <p>
        Piensa en las personas con discapacidad física, visual, auditiva o cognitiva, con movilidad
        reducida, en las personas mayores y en las familias con carritos infantiles.
      </p>
      <p>
        Cualquier persona puede{' '}
        <Link href="/comunicar/">comunicar un problema de accesibilidad</Link> sin registrarse.
        Todas las incidencias y fotografías se revisan antes de publicarse en el mapa, según las{' '}
        <Link href="/normas/">normas de publicación</Link>.
      </p>
      <p>
        La plataforma distingue las actuaciones de {sitio.promotorSiglas} de las actuaciones
        acreditadas del Ayuntamiento. {sitio.promotor} no es el Ayuntamiento y esta web no sustituye
        a sus canales oficiales. Una incidencia solo se marca como solucionada cuando se ha
        comprobado.
      </p>
      <p>
        Con el código privado de seguimiento puedes{' '}
        <Link href="/seguimiento/">consultar el estado de tu incidencia</Link>.
      </p>
    </PaginaProvisional>
  );
}
