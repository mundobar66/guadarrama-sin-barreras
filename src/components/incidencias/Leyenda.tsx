import { INFO_ESTADOS } from '@/lib/incidencias/catalogos';
import { ESTADOS_PUBLICOS } from '@/lib/incidencias/tipos';
import { IconoEstado } from './IconoEstado';

export function Leyenda() {
  return (
    <section
      aria-labelledby="titulo-leyenda"
      className="rounded-lg border border-borde-suave bg-blanco p-4"
    >
      <h3 id="titulo-leyenda" className="text-base font-bold text-azul-900">
        Leyenda: estado de las incidencias
      </h3>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {ESTADOS_PUBLICOS.map((estado) => (
          <li key={estado} className="flex items-start gap-2 text-sm">
            <IconoEstado estado={estado} className="mt-0.5 size-6" />
            <span>
              <strong>{INFO_ESTADOS[estado].nombre}.</strong> {INFO_ESTADOS[estado].descripcion}
            </span>
          </li>
        ))}
        <li className="flex items-start gap-2 text-sm">
          <span
            aria-hidden="true"
            className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-blanco bg-azul-900 text-xs font-bold text-blanco ring-1 ring-tinta"
          >
            3
          </span>
          <span>
            <strong>Grupo.</strong> Varias incidencias cercanas; el número indica cuántas. Al
            acercar el mapa se separan.
          </span>
        </li>
      </ul>
    </section>
  );
}
