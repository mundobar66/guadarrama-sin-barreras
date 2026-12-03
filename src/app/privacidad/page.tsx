import type { Metadata } from 'next';
import { datosLegales, legalConfirmado } from '@/config/legal';

export const metadata: Metadata = { title: 'Privacidad' };

const pendiente = 'pendiente de confirmar por Vecinos por Guadarrama';

export default function Privacidad() {
  const d = datosLegales;
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Información de privacidad</h1>
      <div className="texto-legible mt-6 space-y-6">
        {!legalConfirmado() ? (
          <p
            className="rounded-md border-l-4 border-aviso-borde bg-aviso-fondo p-4 text-aviso-texto"
            data-testid="privacidad-pendiente"
          >
            Esta información está pendiente de los datos que debe confirmar Vecinos por Guadarrama.
            Mientras tanto, la web no recoge datos personales.
          </p>
        ) : null}

        <section aria-labelledby="p-responsable" className="space-y-2">
          <h2 id="p-responsable" className="text-xl font-bold text-azul-900">
            Responsable del tratamiento
          </h2>
          <p>
            {d.responsable ?? pendiente}
            {d.formaJuridica ? ` (${d.formaJuridica})` : ''}.
          </p>
          {d.nif ? <p>NIF: {d.nif}</p> : null}
          {d.domicilio ? <p>Domicilio: {d.domicilio}</p> : null}
          <p>
            Contacto para privacidad:{' '}
            {d.correoPrivacidad ? (
              <a href={`mailto:${d.correoPrivacidad}`}>{d.correoPrivacidad}</a>
            ) : (
              pendiente
            )}
            .
          </p>
        </section>

        <section aria-labelledby="p-datos" className="space-y-2">
          <h2 id="p-datos" className="text-xl font-bold text-azul-900">
            Qué datos se tratan y para qué
          </h2>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong>Datos de la incidencia</strong> (ubicación, tipo, título, descripción y
              fotografías): para revisarla y, si se aprueba, publicarla en el mapa. Las fotografías
              se reducen y se les eliminan los datos ocultos (como la ubicación GPS) antes de
              guardarse. El equipo puede rechazar fotos en las que se reconozca a personas o
              matrículas.
            </li>
            <li>
              <strong>Correo y nombre (opcionales)</strong>: solo si los facilitas y das tu
              consentimiento, para contactarte sobre la incidencia. No se publican nunca y solo los
              consulta el equipo de moderación, que deja constancia de cada consulta.
            </li>
            <li>
              <strong>Dirección IP</strong>: la plataforma no la guarda junto a la incidencia. Para
              evitar abusos se conserva durante un día una huella cifrada e irreversible. Los
              proveedores de alojamiento pueden registrarla temporalmente en sus registros técnicos
              de seguridad.
            </li>
          </ul>
        </section>

        <section aria-labelledby="p-plazos" className="space-y-2">
          <h2 id="p-plazos" className="text-xl font-bold text-azul-900">
            Cuánto tiempo se conservan
          </h2>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              Datos de contacto:{' '}
              {d.conservacionContactosDias
                ? `${d.conservacionContactosDias} días después de cerrar la incidencia${d.plazosProvisionales ? ' (plazo provisional, pendiente de aprobación por VXG)' : ''}`
                : pendiente}
              .
            </li>
            <li>
              Fotografías rechazadas:{' '}
              {d.conservacionFotosRechazadasDias
                ? `${d.conservacionFotosRechazadasDias} días${d.plazosProvisionales ? ' (plazo provisional, pendiente de aprobación por VXG)' : ''}`
                : pendiente}
              .
            </li>
            <li>Las incidencias publicadas forman parte del registro público de barreras.</li>
          </ul>
        </section>

        <section aria-labelledby="p-derechos" className="space-y-2">
          <h2 id="p-derechos" className="text-xl font-bold text-azul-900">
            Tus derechos
          </h2>
          <p>
            Puedes retirar tu consentimiento y ejercer tus derechos de acceso, rectificación,
            supresión, oposición, limitación y portabilidad escribiendo al contacto de privacidad.
            También puedes reclamar ante la Agencia Española de Protección de Datos (
            <a href="https://www.aepd.es">www.aepd.es</a>).
          </p>
        </section>

        <section aria-labelledby="p-terceros" className="space-y-2">
          <h2 id="p-terceros" className="text-xl font-bold text-azul-900">
            Servicios utilizados
          </h2>
          <ul className="list-disc space-y-2 pl-6">
            <li>Los datos se alojan en Supabase, en un centro de datos de la Unión Europea.</li>
            <li>La web se sirve desde GitHub Pages.</li>
            <li>
              Los mapas se cargan de OpenStreetMap: tu navegador se conecta a sus servidores para
              descargar las imágenes del mapa.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
