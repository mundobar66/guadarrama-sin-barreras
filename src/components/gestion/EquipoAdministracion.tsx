'use client';

import { useId, useState } from 'react';
import { clienteGestion } from '@/lib/gestion/cliente';
import {
  confirmacionEquipoValida,
  esIdentificadorUsuario,
  mensajeErrorEquipo,
} from '@/lib/gestion/equipo';

const claseCampo =
  'mt-1 block min-h-11 w-full rounded-md border-2 border-borde bg-blanco px-3 py-2 text-base text-tinta';

/**
 * Equipo (solo administración, P-31, GSB-095). Asigna o revoca un rol con las funciones que ya
 * existen en producción, `api.asignar_rol` y `api.revocar_rol`: exigen administración con segundo
 * factor (aal2), impiden cambiar el propio rol y dejan auditoría a nombre de quien actúa.
 *
 * La cuenta la crea antes la invitación de Supabase (la persona elige su contraseña y su segundo
 * factor). Aquí solo se asigna el rol, y únicamente tras la decisión expresa de VXG.
 */
export function EquipoAdministracion({
  ocupado,
  ejecutar,
  setAviso,
}: {
  ocupado: boolean;
  ejecutar: (fn: () => Promise<void>) => Promise<void>;
  setAviso: (t: string) => void;
}) {
  const id = useId();
  const [usuario, setUsuario] = useState('');
  const [rol, setRol] = useState<'moderador' | 'administrador'>('moderador');
  const [autorizado, setAutorizado] = useState(false);
  const [confirmacion, setConfirmacion] = useState('');
  const uuid = usuario.trim().toLowerCase();
  const valido = esIdentificadorUsuario(uuid);
  const listo = valido && autorizado && confirmacionEquipoValida(uuid, confirmacion);

  const limpiar = () => {
    setUsuario('');
    setConfirmacion('');
    setAutorizado(false);
  };

  const actuar = (accion: 'asignar' | 'revocar') =>
    ejecutar(async () => {
      const { error } =
        accion === 'asignar'
          ? await clienteGestion().rpc('asignar_rol', { p_usuario: uuid, p_rol: rol })
          : await clienteGestion().rpc('revocar_rol', { p_usuario: uuid });
      if (error) throw new Error(mensajeErrorEquipo(error));
      setAviso(
        accion === 'asignar'
          ? `Rol «${rol}» asignado a la cuenta ${uuid.slice(0, 8)}…. Queda registrado en la auditoría.`
          : `Acceso revocado a la cuenta ${uuid.slice(0, 8)}…. Surte efecto inmediato y queda registrado.`,
      );
      limpiar();
    });

  return (
    <section aria-labelledby={`${id}-titulo`} className="rounded-md border-2 border-borde p-4">
      <h2 id={`${id}-titulo`} className="text-xl font-bold text-azul-900">
        Equipo (solo administración)
      </h2>
      <p className="mt-2">
        Para dar acceso a otra persona: primero, VXG lo autoriza; después, se la invita desde
        Supabase (<em>Authentication → Users → Invite user</em>), activa su cuenta y su segundo
        factor; por último, se copia aquí su identificador (columna <em>UID</em> de esa misma
        pantalla). Nadie puede cambiar su propio rol.
      </p>
      <form
        className="mt-4 space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
        }}
      >
        <div>
          <label htmlFor={`${id}-uid`} className="font-semibold">
            Identificador de la cuenta (UID)
          </label>
          <input
            id={`${id}-uid`}
            className={`${claseCampo} font-mono`}
            value={usuario}
            autoComplete="off"
            spellCheck={false}
            maxLength={40}
            aria-describedby={`${id}-uid-ayuda`}
            aria-invalid={usuario !== '' && !valido}
            onChange={(e) => setUsuario(e.target.value)}
          />
          <p id={`${id}-uid-ayuda`} className="mt-1 text-tinta-suave">
            36 caracteres, como 1a2b3c4d-…. {usuario !== '' && !valido ? 'Formato no válido.' : ''}
          </p>
        </div>
        <fieldset>
          <legend className="font-semibold">Rol que se asigna</legend>
          {(['moderador', 'administrador'] as const).map((r) => (
            <label key={r} className="mt-2 flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name={`${id}-rol`}
                value={r}
                checked={rol === r}
                onChange={() => setRol(r)}
                className="h-6 w-6"
              />
              {r === 'moderador'
                ? 'Moderación (revisar, publicar y hacer el seguimiento)'
                : 'Administración (además, retirar publicaciones y gestionar el equipo)'}
            </label>
          ))}
        </fieldset>
        <label className="flex min-h-11 items-start gap-3">
          <input
            type="checkbox"
            checked={autorizado}
            onChange={(e) => setAutorizado(e.target.checked)}
            className="mt-1 h-6 w-6"
          />
          He comprobado en Supabase que este identificador es de la persona que VXG ha autorizado.
        </label>
        <div>
          <label htmlFor={`${id}-conf`} className="font-semibold">
            Para confirmar, escribe los 8 primeros caracteres del identificador
          </label>
          <input
            id={`${id}-conf`}
            className={`${claseCampo} font-mono`}
            value={confirmacion}
            autoComplete="off"
            spellCheck={false}
            maxLength={8}
            onChange={(e) => setConfirmacion(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="boton boton-primario"
            disabled={ocupado || !listo}
            onClick={() => void actuar('asignar')}
          >
            Asignar el rol
          </button>
          <button
            type="button"
            className="boton boton-secundario"
            disabled={ocupado || !listo}
            onClick={() => void actuar('revocar')}
          >
            Revocar el acceso
          </button>
        </div>
      </form>
    </section>
  );
}
