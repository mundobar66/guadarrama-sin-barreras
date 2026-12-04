'use client';

import { useEffect } from 'react';
import { basePath } from '@/config/base-path';
import { esFragmentoDeAcceso } from '@/lib/gestion/acceso';

/**
 * Supabase Auth envía a la «Site URL» (la portada) los enlaces de invitación y recuperación con la
 * plantilla de correo por defecto, con el resultado en el fragmento (`#access_token=…` o
 * `#error_code=…`). Este componente los reenvía a la página de activación, sin recargar datos ni
 * enviar el fragmento a ningún servidor (el fragmento nunca sale del navegador), y sustituye la
 * entrada del historial para que el token no quede en él.
 */
export function RedireccionEnlaceAcceso() {
  useEffect(() => {
    if (esFragmentoDeAcceso(window.location.hash)) {
      window.location.replace(`${basePath}/gestion/activar/${window.location.hash}`);
    }
  }, []);
  return null;
}
