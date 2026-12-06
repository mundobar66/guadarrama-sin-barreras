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
      entradilla="Qué se publica en el mapa, qué no y cómo se revisa cada comunicación."
    >
      <h2 className={claseH2}>Todo se revisa antes de publicarse</h2>
      <p>
        Ninguna incidencia ni fotografía aparece en el mapa hasta que el equipo de moderación de{' '}
        {sitio.promotor} la revisa y la aprueba. El equipo puede corregir el texto, publicar la
        incidencia sin alguna de sus fotos o rechazarla.
      </p>

      <h2 className={claseH2}>Qué se publica</h2>
      <ul className="list-disc space-y-2 pl-6">
        <li>
          Barreras de accesibilidad en cualquier punto del término municipal de Guadarrama,
          incluidas las urbanizaciones y los barrios periféricos.
        </li>
        <li>
          Su ubicación, tipo, título, descripción, a quién afectan y las fotografías aprobadas, con
          un texto alternativo.
        </li>
        <li>El estado de cada incidencia y las actuaciones registradas.</li>
      </ul>

      <h2 className={claseH2}>Qué no se publica</h2>
      <ul className="list-disc space-y-2 pl-6">
        <li>
          Datos personales: nombres, teléfonos, correos o cualquier dato que permita identificar a
          una persona. Tus datos de contacto no se publican nunca.
        </li>
        <li>
          Información sobre la salud o la discapacidad de personas concretas: se retira antes de
          publicar.
        </li>
        <li>Fotografías en las que se reconozcan caras de personas o matrículas de vehículos.</li>
        <li>Insultos, acusaciones contra personas concretas, contenido ofensivo o publicidad.</li>
        <li>Comunicaciones que no traten de una barrera de accesibilidad.</li>
        <li>Incidencias de prueba o que no correspondan a una barrera real.</li>
        <li>Barreras repetidas: se remiten a la incidencia que ya existe.</li>
      </ul>

      <h2 className={claseH2}>{sitio.promotor} no es el Ayuntamiento</h2>
      <p>
        Esta plataforma es una iniciativa ciudadana de {sitio.promotor} ({sitio.promotorSiglas}). No
        es un servicio del Ayuntamiento de Guadarrama ni sustituye a sus canales oficiales. Si hay
        un peligro inmediato, llama al 112.
      </p>
      <p>En cada incidencia se distinguen dos tipos de actuaciones:</p>
      <ul className="list-disc space-y-2 pl-6">
        <li>
          <strong>Actuaciones de {sitio.promotorSiglas}</strong>: lo que hace la asociación vecinal,
          por ejemplo documentar la barrera o comunicarla al Ayuntamiento.
        </li>
        <li>
          <strong>Actuaciones acreditadas del Ayuntamiento</strong>: solo se registran cuando hay
          constancia de ellas.
        </li>
      </ul>
      <p>
        Una incidencia solo se marca como «solucionada» cuando se ha comprobado que la barrera ha
        desaparecido.
      </p>

      <h2 className={claseH2}>Retirada de publicaciones</h2>
      <p>
        Si algo se ha publicado por error o incumple estas normas, puede retirarse. Puedes pedirlo
        con los datos de contacto indicados en la{' '}
        <Link href="/privacidad/">información de privacidad</Link>, indicando el código público de
        la incidencia.
      </p>
    </PaginaProvisional>
  );
}
