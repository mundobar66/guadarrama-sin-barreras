import type { Metadata } from 'next';
import { PaginaProvisional } from '@/components/PaginaProvisional';
import { PendienteVXG } from '@/components/PendienteVXG';
import { datosLegales } from '@/config/legal';

export const metadata: Metadata = { title: 'Accesibilidad' };

export default function Accesibilidad() {
  return (
    <PaginaProvisional
      titulo="Accesibilidad"
      entradilla="Queremos que esta web pueda usarla cualquier persona."
    >
      <h2 className="text-2xl font-bold text-azul-900">Objetivo</h2>
      <p>
        El objetivo es alcanzar el nivel AA de las Pautas de Accesibilidad para el Contenido Web
        (WCAG) 2.2. Todavía no se ha comprobado si se alcanza.
      </p>
      <h2 className="text-2xl font-bold text-azul-900">Situación actual</h2>
      <p>
        Todavía <strong>no se ha realizado</strong> la auditoría de accesibilidad, por lo que no se
        declara el cumplimiento de WCAG 2.2 AA. Cada versión pasa comprobaciones automáticas, que no
        sustituyen a la revisión manual.
      </p>
      <h2 className="text-2xl font-bold text-azul-900">El mapa y su alternativa</h2>
      <p>
        El mapa de incidencias se puede manejar con el teclado, pero toda su información está
        también en la lista <strong>Problemas de accesibilidad detectados</strong>, que aparece
        debajo, con los mismos filtros. El estado de cada incidencia se indica siempre con un icono
        y un texto, no solo con un color.
      </p>
      <p>
        Al comunicar un problema, la ubicación se puede indicar sin el mapa: buscando la calle o con
        tu ubicación actual. No hace falta arrastrar nada.
      </p>
      <p>
        Las imágenes del mapa proceden de OpenStreetMap. Al mostrar el mapa, tu navegador se conecta
        con sus servidores (más detalles en la información de privacidad).
      </p>
      <h2 className="text-2xl font-bold text-azul-900">Comunicar un problema de accesibilidad</h2>
      <p>
        Si encuentras una dificultad para usar esta web, puedes escribir a{' '}
        {datosLegales.correoPrivacidad ? (
          <a href={`mailto:${datosLegales.correoPrivacidad}`}>{datosLegales.correoPrivacidad}</a>
        ) : (
          <PendienteVXG />
        )}
        .
      </p>
      <p>La declaración de accesibilidad completa se publicará tras la auditoría.</p>
    </PaginaProvisional>
  );
}
