'use client';

import dynamic from 'next/dynamic';
import { conexionDatos } from '@/config/datos';

// La biblioteca de Supabase solo se descarga en esta página y solo en el navegador.
const PanelGestion = dynamic(() => import('./PanelGestion'), {
  ssr: false,
  loading: () => <p role="status">Cargando el panel…</p>,
});

export function CargadorPanel() {
  if (!conexionDatos.configurada) {
    return (
      <p data-testid="gestion-no-disponible">El servidor de datos todavía no está configurado.</p>
    );
  }
  return <PanelGestion />;
}
