'use client';

import { useId, useRef, useState } from 'react';
import { basePath } from '@/config/base-path';
import {
  buscar,
  cargarCallejero,
  type Callejero,
  type Sugerencia,
} from '@/lib/comunicar/callejero';

type Props = {
  /** Se llama al elegir una sugerencia. */
  alElegir: (s: Sugerencia) => void;
  idDescripcionExtra?: string;
};

export const URL_CALLEJERO = `${basePath}/datos/callejero.json`;

/**
 * Buscador de calles y portales de Guadarrama (GSB-182). Patrón ARIA 1.2 «combobox» con lista
 * de sugerencias: flechas para recorrerlas, Intro para elegir y Escape para cerrar. El callejero
 * se descarga de esta misma web la primera vez que se usa y la búsqueda se hace en el navegador.
 */
export function BuscadorDireccion({ alElegir, idDescripcionExtra }: Props) {
  const id = useId();
  const idLista = `${id}-lista`;
  const idAyuda = `${id}-ayuda`;
  const [texto, setTexto] = useState('');
  const [callejero, setCallejero] = useState<Callejero | null>(null);
  const [estadoCarga, setEstadoCarga] = useState<'inicial' | 'cargando' | 'listo' | 'error'>(
    'inicial',
  );
  const [abierta, setAbierta] = useState(false);
  const [activa, setActiva] = useState(-1);
  const entrada = useRef<HTMLInputElement>(null);

  function preparar() {
    if (estadoCarga === 'listo' || estadoCarga === 'cargando') return;
    setEstadoCarga('cargando');
    cargarCallejero(URL_CALLEJERO)
      .then((c) => {
        setCallejero(c);
        setEstadoCarga('listo');
      })
      .catch(() => setEstadoCarga('error'));
  }

  const sugerencias: Sugerencia[] = callejero && texto.trim() ? buscar(callejero, texto) : [];
  const visibles = abierta && sugerencias.length > 0;

  function elegir(s: Sugerencia) {
    setTexto(s.etiqueta);
    setAbierta(false);
    setActiva(-1);
    alElegir(s);
  }

  function teclas(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!abierta) setAbierta(true);
      if (sugerencias.length) setActiva((a) => (a + 1) % sugerencias.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (sugerencias.length) setActiva((a) => (a <= 0 ? sugerencias.length - 1 : a - 1));
    } else if (e.key === 'Enter') {
      if (visibles) {
        // Intro dentro del buscador nunca envía el formulario.
        e.preventDefault();
        elegir(sugerencias[activa >= 0 ? activa : 0]!);
      } else if (texto.trim()) {
        e.preventDefault();
      }
    } else if (e.key === 'Escape') {
      if (abierta) {
        e.preventDefault();
        setAbierta(false);
      } else if (texto) {
        e.preventDefault();
        setTexto('');
      }
    }
  }

  let aviso = '';
  if (estadoCarga === 'cargando' && texto.trim()) aviso = 'Cargando el callejero…';
  else if (estadoCarga === 'error')
    aviso =
      'No se ha podido cargar el callejero. Puedes seleccionar un punto en el mapa o utilizar tu ubicación actual.';
  else if (abierta && callejero && texto.trim().length >= 2)
    aviso =
      sugerencias.length === 0
        ? 'No hay ninguna calle de Guadarrama con ese nombre. Prueba con otra palabra o selecciona un punto en el mapa.'
        : `${sugerencias.length} ${sugerencias.length === 1 ? 'sugerencia' : 'sugerencias'}. Usa las flechas para recorrerlas.`;

  return (
    <div className="relative">
      <label htmlFor="campo-direccion" className="font-semibold">
        Buscar una calle o dirección
      </label>
      <p id={idAyuda} className="mt-1 text-sm text-tinta-suave">
        Escribe el nombre de la calle y, si quieres, el número (por ejemplo: «Alfonso Senra 12»).
        Callejero oficial de CartoCiudad (© Instituto Geográfico Nacional, CC BY 4.0).
      </p>
      <input
        ref={entrada}
        id="campo-direccion"
        type="text"
        role="combobox"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="mt-1 block min-h-11 w-full rounded-md border-2 border-borde bg-blanco px-3 py-2 text-base text-tinta"
        value={texto}
        aria-autocomplete="list"
        aria-expanded={visibles}
        aria-controls={idLista}
        aria-activedescendant={visibles && activa >= 0 ? `${id}-op-${activa}` : undefined}
        aria-describedby={[idAyuda, idDescripcionExtra].filter(Boolean).join(' ')}
        onFocus={preparar}
        onChange={(e) => {
          setTexto(e.target.value);
          setActiva(-1);
          setAbierta(true);
          preparar();
        }}
        onKeyDown={teclas}
        onBlur={() => setAbierta(false)}
      />
      <div
        id={idLista}
        role="listbox"
        aria-label="Sugerencias de direcciones"
        hidden={!visibles}
        className="absolute right-0 left-0 z-[1000] mt-1 max-h-80 overflow-y-auto rounded-md border-2 border-borde bg-blanco shadow-lg"
      >
        {sugerencias.map((s, i) => (
          <div
            key={`${s.etiqueta}|${s.poblacion}|${i}`}
            id={`${id}-op-${i}`}
            role="option"
            tabIndex={-1}
            aria-selected={i === activa}
            className={`flex min-h-11 cursor-pointer flex-col justify-center px-3 py-2 ${
              i === activa ? 'bg-azul-50 outline-2 -outline-offset-2 outline-azul-700' : ''
            }`}
            // mousedown (y no click) para que el campo no pierda el foco antes de elegir.
            onMouseDown={(e) => {
              e.preventDefault();
              elegir(s);
            }}
          >
            <span className="font-semibold">{s.etiqueta}</span>
            <span className="text-sm text-tinta-suave">
              {s.poblacion}
              {s.numeroNoEncontrado
                ? ` · el número ${s.numeroNoEncontrado} no figura en el callejero: se mostrará la calle`
                : s.precision === 'via'
                  ? ' · toda la vía (sin número)'
                  : ' · portal'}
            </span>
          </div>
        ))}
      </div>
      <p role="status" className="mt-1 text-sm" data-testid="estado-buscador">
        {aviso}
      </p>
    </div>
  );
}
