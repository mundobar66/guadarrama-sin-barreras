import type { Metadata } from 'next';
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
        La plataforma abarcará todo el término municipal de Guadarrama, incluidas urbanizaciones y
        barrios periféricos.
      </p>
      <p>
        Cualquier vecino podrá comunicar una barrera sin necesidad de registrarse. Todas las
        incidencias y fotografías se revisarán antes de publicarse.
      </p>
      <p>
        La plataforma distinguirá claramente las actuaciones de {sitio.promotorSiglas} de las
        actuaciones acreditadas del Ayuntamiento. Una incidencia solo se marcará como solucionada
        cuando se haya comprobado.
      </p>
    </PaginaProvisional>
  );
}
