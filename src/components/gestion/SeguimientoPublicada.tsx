'use client';

import { useEffect, useRef, useState } from 'react';
import { clienteGestion as cliente } from '@/lib/gestion/cliente';
import { COMENTARIO_MIN, codigoConfirmado, nombreEstado } from '@/lib/gestion/moderacion';
import {
  ACREDITACION_MAX,
  AUTORES_ACTUACION,
  DESCRIPCION_ACTUACION_MAX,
  METODOS_COMPROBACION,
  NOMBRE_AUTOR,
  NOMBRE_METODO,
  NOMBRE_RESULTADO,
  OBSERVACIONES_MAX,
  RESULTADOS_COMPROBACION,
  admiteSolucionada,
  estadosSiguientes,
  hoyEnMadrid,
  validarActuacion,
  validarComprobacion,
} from '@/lib/gestion/seguimiento';
import { fechaLegible } from '@/lib/incidencias/formato';

/**
 * Seguimiento de una incidencia publicada (GSB-083, F4): cambio de estado, actuaciones,
 * comprobaciones y consulta auditada del contacto. Solo usa RPC existentes del esquema `api`;
 * los permisos y las reglas los impone la base de datos (docs/permisos.md).
 */

type Incidencia = { id: string; codigo_publico: string; estado?: string };
type Comun = {
  inc: Incidencia;
  ocupado: boolean;
  ejecutar: (fn: () => Promise<void>) => Promise<void>;
  setAviso: (t: string) => void;
};
type Accion = 'estado' | 'actuacion' | 'comprobacion' | 'contacto';
type Contacto = {
  nombre: string | null;
  email: string | null;
  telefono: string | null;
  consentimiento_en: string | null;
};
type FotoDespues = {
  id: string;
  tipo: string;
  estado_moderacion: string;
  texto_alternativo: string | null;
};

const claseCampo =
  'mt-1 block min-h-11 w-full rounded-md border-2 border-borde bg-blanco px-3 py-2 text-base text-tinta';
const claseOpcion = 'flex min-h-11 items-center gap-3';
const claseMarca = 'h-6 w-6 shrink-0';

const TITULOS: Record<Accion, string> = {
  estado: 'Cambiar el estado',
  actuacion: 'Registrar una actuación',
  comprobacion: 'Registrar una comprobación',
  contacto: 'Ver datos de contacto',
};

export default function SeguimientoPublicada({
  alTerminar,
  ...comun
}: Comun & { alTerminar: () => void }) {
  const [accion, setAccion] = useState<Accion | null>(null);
  const [contacto, setContacto] = useState<Contacto[] | null>(null);
  // El panel no puede consultar las comprobaciones anteriores (no hay RPC): solo se ofrece
  // «solucionada» tras registrar en esta sesión una comprobación «resuelta».
  const [resueltaRegistrada, setResueltaRegistrada] = useState(false);
  const botones = useRef<Partial<Record<Accion, HTMLButtonElement | null>>>({});
  const ultima = useRef<Accion | null>(null);
  const { inc } = comun;

  useEffect(() => {
    if (accion) ultima.current = accion;
    else if (ultima.current) botones.current[ultima.current]?.focus();
  }, [accion]);

  const cerrar = () => setAccion(null);

  return (
    <section aria-labelledby={`seg-${inc.id}-t`} className="mt-4 space-y-3">
      <h4 id={`seg-${inc.id}-t`} className="text-lg font-bold">
        Seguimiento
      </h4>
      <div className="flex flex-wrap gap-3">
        {(Object.keys(TITULOS) as Accion[]).map((a) => (
          <button
            key={a}
            ref={(b) => {
              botones.current[a] = b;
            }}
            type="button"
            className="boton boton-secundario"
            aria-expanded={accion === a}
            onClick={() => setAccion(accion === a ? null : a)}
          >
            {TITULOS[a]}
            <span className="sr-only"> de {inc.codigo_publico}</span>
          </button>
        ))}
      </div>
      {accion === 'estado' ? (
        <FormEstado
          {...comun}
          resueltaRegistrada={resueltaRegistrada}
          alCancelar={cerrar}
          alTerminar={() => {
            setResueltaRegistrada(false);
            cerrar();
            alTerminar();
          }}
        />
      ) : null}
      {accion === 'actuacion' ? (
        <FormActuacion {...comun} alCancelar={cerrar} alTerminar={cerrar} />
      ) : null}
      {accion === 'comprobacion' ? (
        <FormComprobacion
          {...comun}
          alCancelar={cerrar}
          alTerminar={(resuelta) => {
            if (resuelta) setResueltaRegistrada(true);
            cerrar();
          }}
        />
      ) : null}
      {accion === 'contacto' ? (
        <FormContacto
          {...comun}
          alCancelar={cerrar}
          alTerminar={(datos) => {
            // El foco irá al encabezado de los datos, no al botón que abrió el formulario.
            ultima.current = null;
            setContacto(datos);
            cerrar();
          }}
        />
      ) : null}
      {contacto !== null ? (
        <DatosContacto
          inc={inc}
          datos={contacto}
          alOcultar={() => {
            setContacto(null);
            botones.current.contacto?.focus();
          }}
        />
      ) : null}
    </section>
  );
}

/** Campo de confirmación: escribir el código de la incidencia (patrón P-30). */
function CampoCodigo({
  id,
  codigo,
  valor,
  setValor,
}: {
  id: string;
  codigo: string;
  valor: string;
  setValor: (v: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="font-semibold">
        Para confirmar, escribe el código {codigo}
      </label>
      <input
        id={id}
        className={claseCampo}
        value={valor}
        autoComplete="off"
        onChange={(e) => setValor(e.target.value)}
      />
    </div>
  );
}

function Botones({
  textoConfirmar,
  activo,
  alConfirmar,
  alCancelar,
}: {
  textoConfirmar: string;
  activo: boolean;
  alConfirmar: () => void;
  alCancelar: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <button
        type="button"
        className="boton boton-primario"
        disabled={!activo}
        onClick={alConfirmar}
      >
        {textoConfirmar}
      </button>
      <button type="button" className="boton boton-secundario" onClick={alCancelar}>
        Cancelar
      </button>
    </div>
  );
}

/** Mensaje de validación visible y asociado al formulario (no depende del color). */
function Validacion({ id, texto }: { id: string; texto: string | null }) {
  return (
    <p id={id} className="font-semibold">
      {texto ? `Falta completar: ${texto}` : ''}
    </p>
  );
}

function useFocoInicial<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => ref.current?.focus(), []);
  return ref;
}

function FormEstado({
  inc,
  ocupado,
  ejecutar,
  setAviso,
  resueltaRegistrada,
  alCancelar,
  alTerminar,
}: Comun & { resueltaRegistrada: boolean; alCancelar: () => void; alTerminar: () => void }) {
  const actual = inc.estado ?? 'publicada';
  const opciones = estadosSiguientes(actual, { comprobacionResuelta: resueltaRegistrada });
  const [destino, setDestino] = useState('');
  const [comentario, setComentario] = useState('');
  const [codigo, setCodigo] = useState('');
  const primero = useFocoInicial<HTMLInputElement>();
  const id = `est-${inc.id}`;
  const listo =
    destino !== '' &&
    comentario.trim().length >= COMENTARIO_MIN &&
    codigoConfirmado(codigo, inc.codigo_publico);

  return (
    <fieldset className="space-y-3 rounded-md border-2 border-azul-700 p-3">
      <legend className="px-1 font-bold">
        Cambiar el estado de {inc.codigo_publico} (ahora: {nombreEstado(actual)})
      </legend>
      {opciones.length === 0 ? (
        <p>No hay cambios de estado disponibles desde «{nombreEstado(actual)}».</p>
      ) : (
        <fieldset>
          <legend className="font-semibold">Nuevo estado</legend>
          {opciones.map((e, i) => (
            <label key={e} className={claseOpcion}>
              <input
                ref={i === 0 ? primero : undefined}
                type="radio"
                name={`${id}-destino`}
                value={e}
                className={claseMarca}
                checked={destino === e}
                onChange={() => setDestino(e)}
              />
              {nombreEstado(e)}
              {actual === 'solucionada' && e === 'en_proceso' ? ' (reabrir la incidencia)' : ''}
            </label>
          ))}
        </fieldset>
      )}
      {admiteSolucionada(actual) && !resueltaRegistrada ? (
        <p>
          Para marcarla como solucionada, registra antes una comprobación con resultado «resuelta».
          El panel todavía no puede consultar las comprobaciones registradas en sesiones anteriores.
        </p>
      ) : null}
      {destino === 'solucionada' ? (
        <p className="rounded-md border-2 border-aviso-borde bg-aviso-fondo p-2 text-aviso-texto">
          Atención: la incidencia figurará como solucionada en la web pública.
        </p>
      ) : null}
      <div>
        <label htmlFor={`${id}-c`} className="font-semibold">
          Comentario del cambio (obligatorio, mínimo {COMENTARIO_MIN} caracteres; queda en el
          historial)
        </label>
        <input
          id={`${id}-c`}
          className={claseCampo}
          value={comentario}
          maxLength={1000}
          onChange={(e) => setComentario(e.target.value)}
        />
      </div>
      <p>El cambio se verá en la ficha pública y queda registrado a tu nombre en el historial.</p>
      <CampoCodigo
        id={`${id}-cod`}
        codigo={inc.codigo_publico}
        valor={codigo}
        setValor={setCodigo}
      />
      <Botones
        textoConfirmar="Confirmar el cambio de estado"
        activo={!ocupado && listo}
        alCancelar={alCancelar}
        alConfirmar={() =>
          void ejecutar(async () => {
            const { error } = await cliente().rpc('cambiar_estado', {
              p_incidencia: inc.id,
              p_estado: destino,
              p_comentario: comentario.trim(),
            });
            if (error) throw error;
            setAviso(
              `Incidencia ${inc.codigo_publico}: estado cambiado a «${nombreEstado(destino)}».`,
            );
            alTerminar();
          })
        }
      />
    </fieldset>
  );
}

function FormActuacion({
  inc,
  ocupado,
  ejecutar,
  setAviso,
  alCancelar,
  alTerminar,
}: Comun & { alCancelar: () => void; alTerminar: () => void }) {
  const [autor, setAutor] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [fecha, setFecha] = useState(() => hoyEnMadrid());
  const [acreditacion, setAcreditacion] = useState('');
  const [publica, setPublica] = useState(true);
  const [codigo, setCodigo] = useState('');
  const primero = useFocoInicial<HTMLInputElement>();
  const id = `act-${inc.id}`;
  const problema = validarActuacion({ autor, descripcion, fecha, acreditacion });
  const listo = problema === null && codigoConfirmado(codigo, inc.codigo_publico);

  return (
    <fieldset
      className="space-y-3 rounded-md border-2 border-azul-700 p-3"
      aria-describedby={`${id}-val`}
    >
      <legend className="px-1 font-bold">Registrar una actuación en {inc.codigo_publico}</legend>
      <fieldset>
        <legend className="font-semibold">¿Quién ha actuado?</legend>
        {AUTORES_ACTUACION.map((a, i) => (
          <label key={a} className={claseOpcion}>
            <input
              ref={i === 0 ? primero : undefined}
              type="radio"
              name={`${id}-autor`}
              value={a}
              className={claseMarca}
              checked={autor === a}
              onChange={() => setAutor(a)}
            />
            {NOMBRE_AUTOR[a]}
          </label>
        ))}
      </fieldset>
      <p>
        Solo se atribuye una actuación al Ayuntamiento si está acreditada con una referencia
        verificable. Lo que hace VXG (escritos, gestiones…) se registra como actuación de VXG.
      </p>
      <div>
        <label htmlFor={`${id}-d`} className="font-semibold">
          Descripción de la actuación (obligatoria)
        </label>
        <textarea
          id={`${id}-d`}
          className={claseCampo}
          rows={3}
          value={descripcion}
          maxLength={DESCRIPCION_ACTUACION_MAX}
          onChange={(e) => setDescripcion(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`${id}-f`} className="font-semibold">
          Fecha de la actuación
        </label>
        <input
          id={`${id}-f`}
          type="date"
          className={claseCampo}
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`${id}-a`} className="font-semibold">
          Referencia verificable (n.º de registro, resolución, documento…)
          {autor === 'ayuntamiento' ? ' (obligatoria)' : ' (opcional)'}
        </label>
        <input
          id={`${id}-a`}
          className={claseCampo}
          value={acreditacion}
          maxLength={ACREDITACION_MAX}
          required={autor === 'ayuntamiento'}
          onChange={(e) => setAcreditacion(e.target.value)}
        />
      </div>
      <label className={claseOpcion}>
        <input
          type="checkbox"
          className={claseMarca}
          checked={publica}
          onChange={(e) => setPublica(e.target.checked)}
        />
        Mostrar esta actuación en la ficha pública
      </label>
      <p>Una actuación registrada no se puede modificar ni borrar.</p>
      <Validacion id={`${id}-val`} texto={problema} />
      <CampoCodigo
        id={`${id}-cod`}
        codigo={inc.codigo_publico}
        valor={codigo}
        setValor={setCodigo}
      />
      <Botones
        textoConfirmar="Confirmar la actuación"
        activo={!ocupado && listo}
        alCancelar={alCancelar}
        alConfirmar={() =>
          void ejecutar(async () => {
            const { error } = await cliente().rpc('registrar_actuacion', {
              p_incidencia: inc.id,
              p_autor: autor,
              p_descripcion: descripcion.trim(),
              p_fecha: fecha,
              p_acreditacion: acreditacion.trim() || null,
              p_publica: publica,
            });
            if (error) throw error;
            setAviso(`Actuación registrada en ${inc.codigo_publico}.`);
            alTerminar();
          })
        }
      />
    </fieldset>
  );
}

function FormComprobacion({
  inc,
  ocupado,
  ejecutar,
  setAviso,
  alCancelar,
  alTerminar,
}: Comun & { alCancelar: () => void; alTerminar: (resuelta: boolean) => void }) {
  const hoy = hoyEnMadrid();
  const [resultado, setResultado] = useState('');
  const [metodo, setMetodo] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [observaciones, setObservaciones] = useState('');
  const [foto, setFoto] = useState('');
  const [codigo, setCodigo] = useState('');
  // null = cargando; [] = ninguna (o error al cargarlas).
  const [fotos, setFotos] = useState<FotoDespues[] | null>(null);
  const primero = useFocoInicial<HTMLInputElement>();
  const id = `com-${inc.id}`;

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data, error } = await cliente().rpc('fotos_moderacion', { p_incidencia: inc.id });
      const lista = error ? [] : ((data as FotoDespues[] | null) ?? []);
      if (vivo) {
        setFotos(lista.filter((f) => f.tipo === 'despues' && f.estado_moderacion === 'aprobada'));
      }
    })();
    return () => {
      vivo = false;
    };
  }, [inc.id]);

  const sinFotos = fotos === null || fotos.length === 0;
  const problema = validarComprobacion({ resultado, metodo, fecha, observaciones, foto }, hoy);
  const listo = problema === null && codigoConfirmado(codigo, inc.codigo_publico);

  return (
    <fieldset
      className="space-y-3 rounded-md border-2 border-azul-700 p-3"
      aria-describedby={`${id}-val`}
    >
      <legend className="px-1 font-bold">Registrar una comprobación de {inc.codigo_publico}</legend>
      <fieldset>
        <legend className="font-semibold">Resultado</legend>
        {RESULTADOS_COMPROBACION.map((r, i) => (
          <label key={r} className={claseOpcion}>
            <input
              ref={i === 0 ? primero : undefined}
              type="radio"
              name={`${id}-res`}
              value={r}
              className={claseMarca}
              checked={resultado === r}
              onChange={() => setResultado(r)}
            />
            {NOMBRE_RESULTADO[r]}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="font-semibold">Cómo se ha comprobado</legend>
        {METODOS_COMPROBACION.map((m) => {
          const deshabilitado = m === 'fotografia_despues' && sinFotos;
          return (
            <label key={m} className={claseOpcion}>
              <input
                type="radio"
                name={`${id}-met`}
                value={m}
                className={claseMarca}
                checked={metodo === m}
                disabled={deshabilitado}
                onChange={() => setMetodo(m)}
              />
              {NOMBRE_METODO[m]}
              {deshabilitado
                ? fotos === null
                  ? ' (cargando las fotografías…)'
                  : ' (no disponible: no hay fotografías «después» aprobadas)'
                : ''}
            </label>
          );
        })}
      </fieldset>
      {metodo === 'fotografia_despues' && fotos && fotos.length > 0 ? (
        <div>
          <label htmlFor={`${id}-foto`} className="font-semibold">
            Fotografía «después»
          </label>
          <select
            id={`${id}-foto`}
            className={claseCampo}
            value={foto}
            onChange={(e) => setFoto(e.target.value)}
          >
            <option value="">Elige una fotografía</option>
            {fotos.map((f, i) => (
              <option key={f.id} value={f.id}>
                {`Fotografía ${i + 1}: ${f.texto_alternativo ?? 'sin descripción'}`}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div>
        <label htmlFor={`${id}-f`} className="font-semibold">
          Fecha de la comprobación (no puede ser futura)
        </label>
        <input
          id={`${id}-f`}
          type="date"
          max={hoy}
          className={claseCampo}
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`${id}-o`} className="font-semibold">
          Observaciones (opcional; uso interno)
        </label>
        <textarea
          id={`${id}-o`}
          className={claseCampo}
          rows={3}
          value={observaciones}
          maxLength={OBSERVACIONES_MAX}
          onChange={(e) => setObservaciones(e.target.value)}
        />
      </div>
      <p>Una comprobación registrada no se puede modificar ni borrar.</p>
      <Validacion id={`${id}-val`} texto={problema} />
      <CampoCodigo
        id={`${id}-cod`}
        codigo={inc.codigo_publico}
        valor={codigo}
        setValor={setCodigo}
      />
      <Botones
        textoConfirmar="Confirmar la comprobación"
        activo={!ocupado && listo}
        alCancelar={alCancelar}
        alConfirmar={() =>
          void ejecutar(async () => {
            const { error } = await cliente().rpc('registrar_comprobacion', {
              p_incidencia: inc.id,
              p_resultado: resultado,
              p_metodo: metodo,
              p_fecha: fecha,
              p_observaciones: observaciones.trim() || null,
              p_foto: metodo === 'fotografia_despues' ? foto : null,
            });
            if (error) throw error;
            setAviso(
              resultado === 'resuelta'
                ? `Comprobación «resuelta» registrada en ${inc.codigo_publico}. Ya puedes marcarla como solucionada desde «Cambiar el estado».`
                : `Comprobación registrada en ${inc.codigo_publico}.`,
            );
            alTerminar(resultado === 'resuelta');
          })
        }
      />
    </fieldset>
  );
}

function FormContacto({
  inc,
  ocupado,
  ejecutar,
  alCancelar,
  alTerminar,
}: Comun & { alCancelar: () => void; alTerminar: (datos: Contacto[]) => void }) {
  const [codigo, setCodigo] = useState('');
  const primero = useFocoInicial<HTMLInputElement>();
  const id = `con-${inc.id}`;
  return (
    <fieldset className="space-y-3 rounded-md border-2 border-error-texto p-3">
      <legend className="px-1 font-bold">Ver los datos de contacto de {inc.codigo_publico}</legend>
      <p>
        Son datos personales. La consulta queda registrada a tu nombre en la auditoría y hay un
        límite de consultas por hora. Consúltalos solo si los necesitas para gestionar esta
        incidencia y no los copies fuera del panel.
      </p>
      <div>
        <label htmlFor={`${id}-cod`} className="font-semibold">
          Para confirmar, escribe el código {inc.codigo_publico}
        </label>
        <input
          ref={primero}
          id={`${id}-cod`}
          className={claseCampo}
          value={codigo}
          autoComplete="off"
          onChange={(e) => setCodigo(e.target.value)}
        />
      </div>
      <Botones
        textoConfirmar="Confirmar y ver los datos"
        activo={!ocupado && codigoConfirmado(codigo, inc.codigo_publico)}
        alCancelar={alCancelar}
        alConfirmar={() =>
          void ejecutar(async () => {
            const { data, error } = await cliente().rpc('ver_contacto', { p_incidencia: inc.id });
            if (error) throw error;
            alTerminar((data as Contacto[] | null) ?? []);
          })
        }
      />
    </fieldset>
  );
}

function DatosContacto({
  inc,
  datos,
  alOcultar,
}: {
  inc: Incidencia;
  datos: Contacto[];
  alOcultar: () => void;
}) {
  const titulo = useFocoInicial<HTMLHeadingElement>();
  return (
    <div className="space-y-3 rounded-md border-2 border-borde p-3">
      <h5 ref={titulo} tabIndex={-1} className="font-bold">
        Datos de contacto de {inc.codigo_publico} (consulta registrada)
      </h5>
      {datos.length === 0 ? (
        <p>Esta incidencia no tiene datos de contacto guardados.</p>
      ) : (
        datos.map((c, i) => (
          <dl key={i} className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
            <dt className="font-semibold">Nombre</dt>
            <dd>{c.nombre || 'No indicado'}</dd>
            <dt className="font-semibold">Correo electrónico</dt>
            <dd className="break-all">{c.email || 'No indicado'}</dd>
            <dt className="font-semibold">Teléfono</dt>
            <dd>{c.telefono || 'No indicado'}</dd>
            <dt className="font-semibold">Consentimiento</dt>
            <dd>{c.consentimiento_en ? fechaLegible(c.consentimiento_en) : 'No consta'}</dd>
          </dl>
        ))
      )}
      <button type="button" className="boton boton-secundario" onClick={alOcultar}>
        Ocultar los datos de contacto
      </button>
    </div>
  );
}
