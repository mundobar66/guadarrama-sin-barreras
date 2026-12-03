/**
 * Ruta base del sitio.
 *
 * - GitHub Pages (inicial): "/guadarrama-sin-barreras"
 * - Dominio propio (futuro): "" → definir NEXT_PUBLIC_BASE_PATH="" en el entorno de compilación.
 *
 * Se lee de NEXT_PUBLIC_BASE_PATH para poder migrar de alojamiento sin tocar el código.
 */
const raw = process.env.NEXT_PUBLIC_BASE_PATH ?? '/guadarrama-sin-barreras';

export const basePath = raw === '/' ? '' : raw.replace(/\/+$/, '');
