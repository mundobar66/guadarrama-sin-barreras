/**
 * Comunicación de incidencias: validación en el navegador, recodificación de fotografías y envío
 * a la Edge Function `enviar-incidencia`. El servidor vuelve a validarlo todo.
 */
import { cabecerasClavePublica, conexionDatos, urlFunciones } from '@/config/datos';
import { CATEGORIAS, LIMITES_MUNICIPIO } from '@/lib/incidencias/catalogos';
import { PERFILES, type Perfil } from '@/lib/incidencias/tipos';

export const MAX_FOTOS = 6;
const LADO_MAXIMO = 2048;
const CALIDAD_JPEG = 0.85;

export type Borrador = {
  lat: number | null;
  lng: number | null;
  referenciaLugar: string;
  categoria: string;
  titulo: string;
  descripcion: string;
  perfiles: Perfil[];
  contactoNombre: string;
  contactoEmail: string;
  consentimiento: boolean;
  aceptaPrivacidad: boolean;
};

export const BORRADOR_VACIO: Borrador = {
  lat: null,
  lng: null,
  referenciaLugar: '',
  categoria: '',
  titulo: '',
  descripcion: '',
  perfiles: [],
  contactoNombre: '',
  contactoEmail: '',
  consentimiento: false,
  aceptaPrivacidad: false,
};

/** Campo → mensaje. El orden coincide con el del formulario (para el resumen de errores). */
export type Errores = Partial<Record<keyof Borrador | 'ubicacion' | 'fotos', string>>;

export function dentroDeGuadarrama(lat: number, lng: number): boolean {
  return (
    lat >= LIMITES_MUNICIPIO.latMin &&
    lat <= LIMITES_MUNICIPIO.latMax &&
    lng >= LIMITES_MUNICIPIO.lngMin &&
    lng <= LIMITES_MUNICIPIO.lngMax
  );
}

export function validarBorrador(b: Borrador, numFotos: number): Errores {
  const e: Errores = {};
  if (b.lat === null || b.lng === null) {
    e.ubicacion =
      'Indica dónde se encuentra el problema: busca una calle o dirección, selecciona un punto en el mapa o utiliza tu ubicación actual.';
  } else if (!dentroDeGuadarrama(b.lat, b.lng)) {
    e.ubicacion = 'La ubicación elegida está fuera del término municipal de Guadarrama.';
  }
  if (b.referenciaLugar.trim().length > 500) {
    e.referenciaLugar = 'La referencia del lugar no puede superar los 500 caracteres.';
  }
  if (!CATEGORIAS.some((c) => c.slug === b.categoria))
    e.categoria = 'Indica qué dificultad has detectado.';
  const t = b.titulo.trim().length;
  if (t === 0) e.titulo = 'Escribe un título breve (de 5 a 120 caracteres).';
  else if (t < 5 || t > 120)
    e.titulo = `El título debe tener de 5 a 120 caracteres; ahora tiene ${t}.`;
  const d = b.descripcion.trim().length;
  if (d === 0) e.descripcion = 'Cuéntanos el problema (al menos 10 caracteres).';
  else if (d < 10) e.descripcion = `Cuéntanos un poco más: al menos 10 caracteres; ahora hay ${d}.`;
  else if (d > 4000)
    e.descripcion = `La descripción no puede superar 4000 caracteres; ahora tiene ${d}.`;
  if (!b.perfiles.every((p) => (PERFILES as readonly string[]).includes(p))) {
    e.perfiles = 'Hay una opción no válida.';
  }
  if (numFotos > MAX_FOTOS) e.fotos = `Puedes adjuntar como máximo ${MAX_FOTOS} fotografías.`;
  const email = b.contactoEmail.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    e.contactoEmail = 'El correo electrónico no parece válido (ejemplo: nombre@dominio.es).';
  }
  if (email && !b.consentimiento) {
    e.consentimiento = 'Para guardar tu correo, marca la casilla de consentimiento.';
  }
  if (!b.aceptaPrivacidad)
    e.aceptaPrivacidad = 'Debes leer y aceptar la información de privacidad.';
  return e;
}

/**
 * Recodifica una imagen a JPEG (máx. 2048 px de lado) dibujándola en un lienzo. Así se
 * descartan TODOS los metadatos (EXIF, GPS…) antes de que la foto salga del dispositivo y se
 * reduce su tamaño. Respeta la orientación de la cámara.
 */
export async function recodificarFoto(archivo: File): Promise<Blob> {
  if (!archivo.type.startsWith('image/')) throw new Error('El archivo no es una imagen.');
  const imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
  const ancho = Math.max(1, Math.round(imagen.width * escala));
  const alto = Math.max(1, Math.round(imagen.height * escala));
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('No se puede procesar la imagen en este navegador.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ancho, alto);
  ctx.drawImage(imagen, 0, 0, ancho, alto);
  imagen.close();
  return new Promise((resolver, rechazar) =>
    lienzo.toBlob(
      (b) => (b ? resolver(b) : rechazar(new Error('No se ha podido convertir la imagen.'))),
      'image/jpeg',
      CALIDAD_JPEG,
    ),
  );
}

export type Recibo = {
  codigoPublico: string;
  codigoSeguimiento: string;
  fotosRecibidas: number;
  fotosEnviadas: number;
};

export class ErrorEnvio extends Error {}

export async function enviarIncidencia(
  b: Borrador,
  fotos: Blob[],
  trampa: string,
  fetchFn: typeof fetch = fetch,
  testigoTurnstile: string | null = null,
): Promise<Recibo> {
  if (!conexionDatos.configurada) {
    throw new ErrorEnvio('La recepción de incidencias todavía no está disponible.');
  }
  const email = b.contactoEmail.trim();
  const formulario = new FormData();
  formulario.set(
    'datos',
    JSON.stringify({
      titulo: b.titulo.trim(),
      descripcion: b.descripcion.trim(),
      lat: b.lat,
      lng: b.lng,
      categorias: [b.categoria],
      perfiles: b.perfiles,
      referencia_lugar: b.referenciaLugar.trim() || null,
      contacto_nombre: email ? b.contactoNombre.trim() || null : null,
      contacto_email: email || null,
      consentimiento: Boolean(email) && b.consentimiento,
    }),
  );
  formulario.set('sitio_web', trampa);
  if (testigoTurnstile) formulario.set('turnstile', testigoTurnstile);
  fotos.forEach((f, i) => formulario.append('fotos', f, `foto-${i + 1}.jpg`));

  let respuesta: Response;
  try {
    respuesta = await fetchFn(`${urlFunciones}/enviar-incidencia`, {
      method: 'POST',
      headers: cabecerasClavePublica(),
      body: formulario,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new ErrorEnvio(
      'No se ha podido conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo; no se ha perdido lo que has escrito.',
    );
  }
  const cuerpo = (await respuesta.json().catch(() => null)) as Record<string, unknown> | null;
  if (!respuesta.ok) {
    const mensaje = typeof cuerpo?.error === 'string' ? cuerpo.error : null;
    throw new ErrorEnvio(
      mensaje ?? `El servidor no ha podido recibir la comunicación (error ${respuesta.status}).`,
    );
  }
  if (typeof cuerpo?.codigo_publico !== 'string' || typeof cuerpo.codigo_seguimiento !== 'string') {
    throw new ErrorEnvio('La respuesta del servidor no es válida.');
  }
  return {
    codigoPublico: cuerpo.codigo_publico,
    codigoSeguimiento: cuerpo.codigo_seguimiento,
    fotosRecibidas: Number(cuerpo.fotos_recibidas ?? 0),
    fotosEnviadas: Number(cuerpo.fotos_enviadas ?? fotos.length),
  };
}
