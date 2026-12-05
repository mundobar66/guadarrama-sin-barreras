import type { ReactNode } from 'react';

/**
 * Marcador visible para un dato legal que solo puede facilitar Vecinos por Guadarrama
 * (CLAUDE.md, RF-16): nunca se sustituye por un dato inventado.
 */
export function PendienteVXG({ children }: { children?: ReactNode }) {
  return (
    <span
      className="rounded border border-aviso-borde bg-aviso-fondo px-1 font-semibold text-aviso-texto"
      data-testid="pendiente-vxg"
    >
      {children ?? 'pendiente de confirmar por VXG'}
    </span>
  );
}
