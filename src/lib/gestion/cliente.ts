import { createClient } from '@supabase/supabase-js';
import { basePath } from '@/config/base-path';
import { conexionDatos } from '@/config/datos';

/**
 * Clientes de Supabase del equipo de moderación (solo navegador, clave pública).
 *
 * · Panel (`/gestion/`): sesión en sessionStorage (se cierra al cerrar el navegador).
 * · Activación (`/gestion/activar/`): sesión SOLO EN MEMORIA y con otra clave de almacenamiento.
 *   La sesión que abre un enlace de invitación o recuperación nunca llega al panel: si la persona
 *   abandona la activación sin fijar la contraseña, no queda ninguna sesión utilizable.
 * · `detectSessionInUrl: false` en ambos: los enlaces se procesan de forma explícita
 *   (src/lib/gestion/acceso.ts) y solo tras una acción de la persona.
 */
export function crearClienteGestion() {
  return createClient(conexionDatos.url, conexionDatos.claveAnonima, {
    db: { schema: 'api' },
    auth: {
      storage: window.sessionStorage,
      storageKey: 'gsb-gestion',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
}

export function crearClienteActivacion() {
  return createClient(conexionDatos.url, conexionDatos.claveAnonima, {
    db: { schema: 'api' },
    auth: {
      storageKey: 'gsb-activacion',
      persistSession: false,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
}

/** URL absoluta de la página de activación (destino de los correos de recuperación). */
export function urlActivacion(origen: string = window.location.origin): string {
  return `${origen}${basePath}/gestion/activar/`;
}

let clienteUnico: ReturnType<typeof crearClienteGestion> | null = null;
/** Cliente único del panel, compartido por sus componentes (solo navegador). */
export function clienteGestion() {
  clienteUnico ??= crearClienteGestion();
  return clienteUnico;
}
