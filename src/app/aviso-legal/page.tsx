import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginaProvisional } from '@/components/PaginaProvisional';
import { PendienteVXG } from '@/components/PendienteVXG';
import { datosLegales } from '@/config/legal';
import { sitio } from '@/config/site';

export const metadata: Metadata = { title: 'Aviso legal' };

const claseH2 = 'text-2xl font-bold text-azul-900';

export default function AvisoLegal() {
  const d = datosLegales;
  return (
    <PaginaProvisional titulo="Aviso legal" entradilla={`Datos del titular de ${sitio.nombre}.`}>
      <h2 className={claseH2}>Titular</h2>
      <ul className="list-disc space-y-1 pl-6">
        <li>Titular: {d.responsable ?? <PendienteVXG />}.</li>
        <li>Forma jurídica: {d.formaJuridica ?? <PendienteVXG />}.</li>
        <li>NIF: {d.nif ?? <PendienteVXG />}.</li>
        <li>Domicilio: {d.domicilio ?? <PendienteVXG />}.</li>
        <li>
          Datos de inscripción en el registro público correspondiente: <PendienteVXG />.
        </li>
        <li>
          Correo de contacto:{' '}
          {d.correoPrivacidad ? (
            <a href={`mailto:${d.correoPrivacidad}`}>{d.correoPrivacidad}</a>
          ) : (
            <PendienteVXG />
          )}
          .
        </li>
      </ul>

      <h2 className={claseH2}>Objeto</h2>
      <p>
        {sitio.nombre} es una plataforma ciudadana para detectar, documentar y ayudar a solucionar
        las barreras de accesibilidad del término municipal de Guadarrama. No es un servicio del
        Ayuntamiento de Guadarrama. Comunicar una incidencia no supone afiliación ni apoyo a ninguna
        opción política.
      </p>

      <h2 className={claseH2}>Contenido publicado</h2>
      <p>
        Las incidencias las comunican vecinos y vecinas, y se revisan antes de publicarse según las{' '}
        <Link href="/normas/">normas de publicación</Link>. La información es orientativa: el estado
        de una barrera puede haber cambiado desde su última revisión.
      </p>

      <h2 className={claseH2}>Propiedad intelectual</h2>
      <ul className="list-disc space-y-2 pl-6">
        <li>
          El logotipo y el nombre de {sitio.promotor} pertenecen a {sitio.promotor}.
        </li>
        <li>
          Los mapas proceden de OpenStreetMap; sus datos son © colaboradores de OpenStreetMap, con
          licencia ODbL.
        </li>
        <li>
          Licencia de los textos, de las fotografías aportadas y del código de la plataforma:{' '}
          <PendienteVXG />.
        </li>
      </ul>

      <h2 className={claseH2}>Privacidad</h2>
      <p>
        El tratamiento de datos personales se explica en la{' '}
        <Link href="/privacidad/">información de privacidad</Link>.
      </p>
    </PaginaProvisional>
  );
}
