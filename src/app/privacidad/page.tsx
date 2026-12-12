import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { PendienteVXG } from '@/components/PendienteVXG';
import { datosLegales, legalConfirmado } from '@/config/legal';
import { recuperacionActivada } from '@/config/seguimiento';
import { turnstileActivado } from '@/config/turnstile';

export const metadata: Metadata = { title: 'Privacidad' };

/**
 * Sección de la información de privacidad. Información por capas: las secciones esenciales se
 * muestran siempre; el detalle (`plegable`) queda en un desplegable nativo, accesible con teclado
 * y lector de pantalla, con su contenido completo en la página.
 */
function Seccion({
  id,
  titulo,
  plegable = false,
  children,
}: {
  id: string;
  titulo: string;
  plegable?: boolean;
  children: ReactNode;
}) {
  if (!plegable) {
    return (
      <section aria-labelledby={id} className="space-y-2">
        <h2 id={id} className="text-xl font-bold text-azul-900">
          {titulo}
        </h2>
        {children}
      </section>
    );
  }
  return (
    <details className="desplegable" data-testid={`desplegable-${id}`}>
      <summary>
        <h2 id={id} className="inline text-xl font-bold text-azul-900">
          {titulo}
        </h2>
      </summary>
      <section aria-labelledby={id} className="mt-3 space-y-2">
        {children}
      </section>
    </details>
  );
}

/**
 * Información de privacidad (F5, GSB-083, GSB-089 y GSB-106). Describe lo que la plataforma hace
 * realmente. Los datos que VXG aún no ha confirmado (bases jurídicas, plazos) se muestran como
 * pendientes y, mientras falten las bases jurídicas, la recepción de incidencias está cerrada.
 */
export default function Privacidad() {
  const d = datosLegales;
  const correo = d.correoPrivacidad ? (
    <a href={`mailto:${d.correoPrivacidad}`}>{d.correoPrivacidad}</a>
  ) : (
    <PendienteVXG />
  );
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Información de privacidad</h1>
      <div className="texto-legible mt-6 space-y-8">
        {!legalConfirmado() ? (
          <p
            className="rounded-md border-l-4 border-aviso-borde bg-aviso-fondo p-4 text-aviso-texto"
            data-testid="privacidad-pendiente"
          >
            La comunicación de nuevas incidencias está <strong>temporalmente cerrada</strong>{' '}
            mientras Vecinos por Guadarrama confirma las bases jurídicas indicadas como pendientes.
            Mientras tanto, la web no recoge datos de nuevas incidencias.
          </p>
        ) : null}

        <Seccion id="p-responsable" titulo="Responsable del tratamiento">
          <ul className="list-disc space-y-1 pl-6">
            <li>Responsable: {d.responsable ?? <PendienteVXG />}.</li>
            <li>Forma jurídica: {d.formaJuridica ?? <PendienteVXG />}.</li>
            <li>NIF: {d.nif ?? <PendienteVXG />}.</li>
            <li>Domicilio: {d.domicilio ?? <PendienteVXG />}.</li>
            <li>Correo de contacto para privacidad: {correo}.</li>
            <li>
              Delegado o delegada de protección de datos:{' '}
              <PendienteVXG>pendiente de confirmar por VXG</PendienteVXG>. Mientras tanto, dirige
              cualquier consulta sobre protección de datos a {correo}.
            </li>
          </ul>
        </Seccion>

        <Seccion id="p-resumen" titulo="En pocas palabras">
          <ul className="list-disc space-y-1 pl-6">
            <li>Puedes comunicar una barrera sin registrarte.</li>
            <li>Todo lo que envías lo revisa el equipo de moderación antes de publicarse.</li>
            <li>Tu nombre y tu correo son opcionales y no se publican nunca.</li>
            <li>La web no usa cookies ni herramientas de analítica.</li>
          </ul>
          <p className="text-tinta-suave">Abre cada apartado para ver el detalle.</p>
        </Seccion>

        <Seccion plegable id="p-datos" titulo="Qué datos se recogen al comunicar una barrera">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong>Ubicación de la barrera</strong> (obligatoria): el punto que eliges en el
              mapa. Si pulsas «Usar mi ubicación actual», tu navegador te pide permiso y la posición
              solo se usa para colocar ese punto; se envía únicamente el punto elegido. Si la
              incidencia se publica, ese punto aparece en el mapa público.
            </li>
            <li>
              <strong>Datos de la barrera</strong>: tipo, título, descripción, referencia del lugar
              (opcional) y personas a las que afecta (opcional). Se publican si la incidencia se
              aprueba. El equipo puede corregir el texto para quitar datos personales. No escribas
              nombres ni datos de otras personas.
            </li>
            <li>
              <strong>Fotografías</strong> (opcionales, hasta 6): ver el apartado siguiente.
            </li>
            <li>
              <strong>Nombre y correo electrónico</strong> (opcionales): solo se guardan si escribes
              un correo y marcas la casilla de consentimiento; sin correo, el nombre no se guarda.
              Sirven únicamente para pedirte aclaraciones sobre la incidencia
              {recuperacionActivada
                ? ' y, si lo pides, para enviarte un enlace temporal con el estado de tus incidencias'
                : ''}
              . No se publican nunca. Solo los puede consultar el equipo de moderación, con
              contraseña y verificación en dos pasos; cada consulta queda registrada.
            </li>
            <li>
              <strong>Código privado de seguimiento</strong>: al enviar la incidencia recibes un
              código que solo se muestra esa vez. En la base de datos se guarda solo un resumen
              cifrado irreversible, por lo que no se puede recuperar. Con él puedes consultar el
              estado en <Link href="/seguimiento/">Consultar mi incidencia</Link>, que solo muestra
              el estado y las fechas; el código se envía cifrado (HTTPS) y no se guarda en el
              navegador.
            </li>
          </ul>
        </Seccion>

        <Seccion plegable id="p-fotos" titulo="Fotografías y su moderación">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              Antes de enviarlas, tu dispositivo las reduce y elimina sus datos ocultos (como la
              ubicación GPS o el modelo de la cámara). El servidor vuelve a eliminar esos datos al
              recibirlas.
            </li>
            <li>
              Se guardan en un almacenamiento privado («cuarentena») al que solo accede el equipo de
              moderación.
            </li>
            <li>
              Solo se publican las que el equipo aprueba, con un texto alternativo. No se publican
              fotos en las que se reconozca a personas o matrículas (consulta las{' '}
              <Link href="/normas/">normas de publicación</Link>).
            </li>
            <li>
              Las fotos rechazadas no se publican y permanecen en el almacenamiento privado (ver
              «Cuánto tiempo se conservan»).
            </li>
          </ul>
        </Seccion>

        <Seccion plegable id="p-tecnicos" titulo="Datos técnicos">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong>Dirección IP</strong>: la plataforma no la guarda junto a la incidencia. Para
              limitar los envíos abusivos guarda una huella seudonimizada (un resumen con una clave
              secreta), que se elimina al cabo de un día.
            </li>
            <li>
              Los intentos fallidos de consulta con un código de seguimiento se registran también
              con una huella seudonimizada, para impedir consultas masivas.
            </li>
            {recuperacionActivada ? (
              <li data-testid="privacidad-recuperacion">
                Al pedir el enlace de recuperación por correo se guardan huellas seudonimizadas de
                la conexión y del correo (nunca el correo ni la IP), que se borran al cabo de un
                día. El enlace caduca a los 30 minutos y solo muestra el estado de las incidencias.
              </li>
            ) : null}
            <li>
              Los proveedores técnicos indicados más abajo pueden registrar la dirección IP en sus
              propios registros de seguridad y funcionamiento.
            </li>
          </ul>
        </Seccion>

        <Seccion plegable id="p-finalidad" titulo="Para qué se usan y con qué base jurídica">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              Revisar las barreras comunicadas, publicarlas en el mapa si se aprueban y hacer su
              seguimiento. Base jurídica: {d.baseJuridicaGestion ?? <PendienteVXG />}.
            </li>
            <li>
              Contactarte sobre tu incidencia
              {recuperacionActivada
                ? ' y enviarte, cuando lo pidas, el enlace para consultarla'
                : ''}
              , solo si nos das tu correo. Base jurídica: tu consentimiento, que puedes retirar en
              cualquier momento.
            </li>
            <li>
              Proteger la plataforma frente a abusos (huellas seudonimizadas). Base jurídica:{' '}
              {d.baseJuridicaAbusos ?? <PendienteVXG />}.
            </li>
          </ul>
        </Seccion>

        <Seccion plegable id="p-separacion" titulo="Separación de cualquier actividad política">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              {d.responsable ?? 'El responsable'} usa los datos de esta plataforma{' '}
              <strong>solo</strong> para gestionar las incidencias de accesibilidad.
            </li>
            <li>
              No los usa para fines electorales, afiliación, propaganda ni comunicación política, y
              no los incorpora a ficheros de afiliados, simpatizantes o contactos.
            </li>
            <li>
              Se guardan en un sistema propio de la plataforma, separado de cualquier otra
              actividad, al que solo accede el equipo de moderación.
            </li>
            <li>
              Comunicar una incidencia no supone afiliación ni apoyo a ninguna opción política.
            </li>
          </ul>
        </Seccion>

        <Seccion plegable id="p-quien" titulo="Quién puede ver los datos">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              Cualquier persona: solo las incidencias y fotografías aprobadas (ubicación, tipo,
              título, descripción, estado y fotos).
            </li>
            <li>
              El equipo de moderación designado por {d.responsable ?? 'el responsable'}: todo lo
              enviado, incluidos los datos de contacto. Accede con contraseña y verificación en dos
              pasos, y sus acciones quedan registradas.
            </li>
            <li>La plataforma no envía los datos de contacto a nadie más.</li>
          </ul>
        </Seccion>

        <Seccion plegable id="p-plazos" titulo="Cuánto tiempo se conservan">
          {d.plazosAprobadosEn ? (
            <p className="rounded-md border-l-4 border-aviso-borde bg-aviso-fondo p-4 text-aviso-texto">
              Los plazos de conservación los aprobó {d.responsable ?? 'el responsable'} el{' '}
              {d.plazosAprobadosEn} y se revisan al menos una vez al año.{' '}
              {d.borradoAutomaticoActivo ? null : (
                <>
                  <strong>
                    El borrado automático de los datos de contacto, las fotos rechazadas y las
                    incidencias no publicadas aún no está activo
                  </strong>
                  : hasta que se active, puedes pedir en cualquier momento que se supriman tus
                  datos. La limpieza diaria de los registros técnicos de seguridad sí está activa.
                </>
              )}
            </p>
          ) : (
            <p className="rounded-md border-l-4 border-aviso-borde bg-aviso-fondo p-4 text-aviso-texto">
              Los plazos de conservación son <strong>provisionales</strong> y están pendientes de
              aprobación por Vecinos por Guadarrama.{' '}
              <strong>
                El borrado automático de los datos de contacto y de las fotos rechazadas aún no está
                activo
              </strong>
              : mientras tanto, se conservan hasta que pidas su supresión o se apruebe el plazo. La
              limpieza diaria de los registros técnicos de seguridad sí está activa.
            </p>
          )}
          <ul className="list-disc space-y-2 pl-6">
            <li>
              Nombre y correo:{' '}
              {d.conservacionContactosDias
                ? `${d.plazosAprobadosEn ? 'hasta' : 'propuesta provisional de'} ${d.conservacionContactosDias} días después de cerrar la incidencia`
                : 'plazo'}
              {d.plazosAprobadosEn ? (
                ', o antes si retiras tu consentimiento o pides que se borren.'
              ) : (
                <>
                  {' '}
                  (<PendienteVXG>pendiente de aprobación por VXG</PendienteVXG>).
                </>
              )}
            </li>
            <li>
              Fotografías rechazadas:{' '}
              {d.conservacionFotosRechazadasDias
                ? `${d.plazosAprobadosEn ? 'hasta' : 'propuesta provisional de'} ${d.conservacionFotosRechazadasDias} días después del rechazo`
                : 'plazo'}
              {d.plazosAprobadosEn ? (
                '.'
              ) : (
                <>
                  {' '}
                  (<PendienteVXG>pendiente de aprobación por VXG</PendienteVXG>).
                </>
              )}
            </li>
            {d.plazosAprobadosEn && d.conservacionIncidenciasNoPublicadasDias ? (
              <li>
                Incidencias rechazadas o duplicadas, con su historial: hasta{' '}
                {d.conservacionIncidenciasNoPublicadasDias} días después de cerrarlas.
              </li>
            ) : null}
            <li>
              Huella seudonimizada de los envíos: un día como máximo; se borra automáticamente cada
              día.
            </li>
            <li>
              Registro de intentos fallidos de seguimiento: 7 días; se borra automáticamente cada
              día.
            </li>
            {d.plazosAprobadosEn ? (
              <>
                <li>
                  Incidencias publicadas, sus fotografías y su historial: mientras estén publicadas,
                  como registro público de la accesibilidad del municipio. No contienen datos
                  personales, porque se retiran al moderar.
                </li>
                {d.conservacionAuditoriaDias ? (
                  <li>
                    Registro de acciones del equipo de moderación:{' '}
                    {Math.round(d.conservacionAuditoriaDias / 365)} años.
                  </li>
                ) : null}
              </>
            ) : (
              <li>
                Incidencias publicadas, su historial y el registro de acciones del equipo: plazo{' '}
                <PendienteVXG />.
              </li>
            )}
          </ul>
          <p>
            Puedes pedir en cualquier momento que se borren tu nombre, tu correo o tus fotografías
            escribiendo a {correo}. Indica el código público de la incidencia (por ejemplo,
            GSB-2026-000123) y el correo que facilitaste. No envíes tu código privado.
          </p>
        </Seccion>

        <Seccion
          plegable
          id="p-terceros"
          titulo="Proveedores técnicos (encargados del tratamiento)"
        >
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong>Supabase</strong>: base de datos, almacenamiento de fotografías, funciones del
              servidor y cuentas del equipo de moderación. Los datos se alojan en la región
              eu-central-1 (Fráncfort, Alemania), sobre infraestructura de Amazon Web Services.
              Supabase es una empresa con sede en Estados Unidos, y su personal de soporte puede
              acceder a ellos desde fuera de la Unión Europea.
            </li>
            <li>
              <strong>GitHub Pages</strong> (GitHub Inc., Estados Unidos): sirve las páginas de esta
              web y registra datos técnicos de las visitas, como la dirección IP.
            </li>
            <li data-testid="privacidad-copias">
              <strong>Copias de seguridad en GitHub</strong> (GitHub Inc., Estados Unidos):{' '}
              {d.copiasCifradasDesde ? (
                <>
                  desde el {d.copiasCifradasDesde}, cada día se guarda en GitHub una copia de la
                  base de datos y de las fotografías,{' '}
                </>
              ) : (
                <>
                  <strong>por ahora no se hacen</strong>. Cuando VXG las active, se indicará aquí la
                  fecha. Cada día se guardará en GitHub una copia de la base de datos y de las
                  fotografías,{' '}
                </>
              )}
              <strong>cifrada antes de salir de Supabase</strong> con la clave pública de VXG. Cada
              copia se conserva <strong>90 días</strong> y después se borra. La clave privada, la
              única que permite descifrarlas, la custodia <strong>exclusivamente VXG</strong>, fuera
              de GitHub y de Supabase: ni GitHub ni nadie con acceso al repositorio puede leer su
              contenido.
            </li>
            {recuperacionActivada ? (
              <li>
                <strong>SiteGround</strong>: servidor de correo del dominio de VXG, que envía los
                correos de la plataforma (por ejemplo, el enlace de recuperación).
              </li>
            ) : null}
            {turnstileActivado ? (
              <li data-testid="privacidad-turnstile">
                <strong>Cloudflare Turnstile</strong> (Cloudflare Inc., Estados Unidos): al enviar
                una comunicación o pedir el enlace de recuperación, comprueba que no se trata de un
                envío automático. Tu navegador se conecta a sus servidores, que reciben tu dirección
                IP y datos técnicos del navegador. No usa cookies publicitarias.
              </li>
            ) : null}
            <li>
              <strong>OpenStreetMap</strong> (OpenStreetMap Foundation, Reino Unido): al mostrarse
              un mapa, tu navegador descarga sus imágenes («teselas») directamente de sus
              servidores, que reciben tu dirección IP.
            </li>
            <li>
              Por tanto, <strong>no todos los datos se tratan solo en la Unión Europea</strong>: hay
              accesos o registros técnicos en Estados Unidos y en el Reino Unido. Contratos de
              encargo del tratamiento y garantías de las transferencias internacionales:{' '}
              <PendienteVXG />.
            </li>
          </ul>
        </Seccion>

        <Seccion plegable id="p-cookies" titulo="Cookies y almacenamiento en el navegador">
          <ul className="list-disc space-y-2 pl-6">
            <li>Esta web no instala cookies ni usa herramientas de analítica o publicidad.</li>
            <li>
              Al comunicar una barrera, lo que escribes y tus fotos se quedan en la memoria de la
              página hasta que lo envías; no se guarda nada en tu dispositivo.
            </li>
            <li>
              Solo el panel del equipo de moderación guarda la sesión en el almacenamiento de la
              pestaña del navegador («sessionStorage»), que se borra al cerrarla.
            </li>
          </ul>
        </Seccion>

        <Seccion id="p-derechos" titulo="Tus derechos y cómo ejercerlos">
          <p>
            Puedes ejercer tus derechos de acceso, rectificación, supresión, oposición, limitación
            del tratamiento y portabilidad, y retirar tu consentimiento, escribiendo a {correo}.
            Indica qué derecho quieres ejercer y el código público de la incidencia.
          </p>
          <p>
            Si consideras que no se han atendido tus derechos, puedes reclamar ante la Agencia
            Española de Protección de Datos (<a href="https://www.aepd.es">www.aepd.es</a>).
          </p>
        </Seccion>
      </div>
    </div>
  );
}
