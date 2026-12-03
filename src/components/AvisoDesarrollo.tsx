import { sitio } from '@/config/site';

/** Franja que identifica claramente la web como versión en desarrollo. */
export function AvisoDesarrollo() {
  if (!sitio.enDesarrollo) return null;
  return (
    <div
      className="border-b-2 border-aviso-borde bg-aviso-fondo text-aviso-texto"
      data-testid="aviso-desarrollo"
    >
      <p className="contenedor py-2 text-sm">
        <strong>Versión en desarrollo ({sitio.version}).</strong> Esta web está en construcción y
        todavía no recoge incidencias. Los contenidos son provisionales.
      </p>
    </div>
  );
}
