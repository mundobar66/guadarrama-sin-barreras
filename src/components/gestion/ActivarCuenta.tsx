'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  CONTRASENA_MIN,
  type EnlaceActivacion,
  leerEnlaceActivacion,
  mensajeErrorAcceso,
  validarContrasena,
} from '@/lib/gestion/acceso';
import { crearClienteActivacion } from '@/lib/gestion/cliente';

/**
 * Activación de la cuenta del equipo y restablecimiento de la contraseña (GSB-065).
 *
 * Seguridad (docs/seguridad.md, ADR-0019):
 *   · El enlace NO se consume al abrir la página, solo al pulsar «Continuar»: los analizadores
 *     de enlaces de los servicios de correo no pueden gastarlo.
 *   · El token se borra de la barra de direcciones nada más leerlo.
 *   · La sesión del enlace vive solo en memoria y se cierra al guardar la contraseña.
 *   · Si la cuenta ya tiene segundo factor (TOTP), se exige el código antes de cambiar la
 *     contraseña: un correo robado no basta para cambiarla.
 *   · La contraseña la escribe y la conoce solo la persona titular (mínimo 12 caracteres).
 */

type Fase =
  | { tipo: 'sin-enlace' }
  | { tipo: 'enlace-erroneo'; mensaje: string }
  | { tipo: 'confirmar'; enlace: Extract<EnlaceActivacion, { tipo: 'token' | 'sesion' }> }
  | { tipo: 'mfa'; factorId: string; correo: string }
  | { tipo: 'contrasena'; correo: string };

const claseCampo =
  'mt-1 block min-h-11 w-full rounded-md border-2 border-borde bg-blanco px-3 py-2 text-base text-tinta';

let clienteUnico: ReturnType<typeof crearClienteActivacion> | null = null;
function cliente() {
  clienteUnico ??= crearClienteActivacion();
  return clienteUnico;
}

/** Estado inicial a partir del enlace (el componente solo se monta en el navegador). */
function faseInicial(): Fase {
  const enlace = leerEnlaceActivacion(window.location.search, window.location.hash);
  if (enlace.tipo === 'ninguno') return { tipo: 'sin-enlace' };
  if (enlace.tipo === 'error') {
    return { tipo: 'enlace-erroneo', mensaje: mensajeErrorAcceso({ code: enlace.codigo }) };
  }
  return { tipo: 'confirmar', enlace };
}

export default function ActivarCuenta() {
  const router = useRouter();
  const [fase, setFase] = useState<Fase>(faseInicial);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [mostrar, setMostrar] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const montado = useRef(false);

  useEffect(() => {
    // El token no debe quedar en la barra de direcciones, el historial ni capturas de pantalla.
    if (window.location.search || window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);

  useEffect(() => {
    // El foco se mueve al título en cada cambio de paso, pero no al cargar la página.
    if (montado.current) titulo.current?.focus();
    montado.current = true;
  }, [fase.tipo]);

  async function ejecutar(fn: () => Promise<void>) {
    setOcupado(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(mensajeErrorAcceso(e));
    } finally {
      setOcupado(false);
    }
  }

  /** Tras verificar el enlace: ¿hace falta el segundo factor antes de cambiar la contraseña? */
  async function siguientePaso() {
    const sb = cliente();
    const { data: usuario, error: e1 } = await sb.auth.getUser();
    if (e1 || !usuario.user) throw e1 ?? new Error('No se ha podido comprobar la cuenta.');
    const correo = usuario.user.email ?? '';
    const { data: nivel, error: e2 } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (e2) throw e2;
    if (nivel?.nextLevel === 'aal2' && nivel.currentLevel !== 'aal2') {
      const verificado = (usuario.user.factors ?? []).find(
        (f) => f.factor_type === 'totp' && f.status === 'verified',
      );
      if (!verificado) throw new Error('No se encuentra el segundo factor de la cuenta.');
      return setFase({ tipo: 'mfa', factorId: verificado.id, correo });
    }
    setFase({ tipo: 'contrasena', correo });
  }

  const alerta = (
    <div
      role="alert"
      className={
        error ? 'rounded-md border-2 border-error-texto bg-error-fondo p-3 text-error-texto' : ''
      }
    >
      {error}
    </div>
  );

  const enlacePanel = (
    <p>
      <Link href="/gestion/">Ir al panel de moderación</Link>, donde puedes pedir un enlace nuevo
      con «¿Has olvidado la contraseña o no la has creado todavía?».
    </p>
  );

  if (fase.tipo === 'sin-enlace') {
    return (
      <div className="max-w-xl space-y-4">
        <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
          Falta el enlace del correo
        </h2>
        <p>
          Esta página se abre desde el enlace del correo de invitación o de recuperación de la
          contraseña. Si has llegado escribiendo la dirección, abre el correo y pulsa su enlace.
        </p>
        {enlacePanel}
      </div>
    );
  }

  if (fase.tipo === 'enlace-erroneo') {
    return (
      <div className="max-w-xl space-y-4">
        <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
          No se puede usar este enlace
        </h2>
        <p
          role="alert"
          className="rounded-md border-2 border-error-texto bg-error-fondo p-3 text-error-texto"
        >
          {fase.mensaje}
        </p>
        {enlacePanel}
      </div>
    );
  }

  if (fase.tipo === 'confirmar') {
    const { enlace } = fase;
    const esInvitacion = enlace.type === 'invite';
    return (
      <div className="max-w-xl space-y-4">
        <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
          {esInvitacion ? 'Activar tu cuenta' : 'Crear una contraseña nueva'}
        </h2>
        {alerta}
        <p>
          {esInvitacion
            ? 'Has recibido una invitación al equipo de moderación de Guadarrama sin barreras.'
            : 'Has pedido crear una contraseña nueva para tu cuenta del equipo de moderación.'}{' '}
          Pulsa «Continuar» para comprobar el enlace. Después elegirás tu contraseña. Nadie más la
          verá ni la conocerá.
        </p>
        <button
          type="button"
          className="boton boton-primario"
          disabled={ocupado}
          onClick={() =>
            void ejecutar(async () => {
              const sb = cliente();
              const { error: e } =
                enlace.tipo === 'token'
                  ? await sb.auth.verifyOtp({ token_hash: enlace.tokenHash, type: enlace.type })
                  : await sb.auth.setSession({
                      access_token: enlace.accessToken,
                      refresh_token: enlace.refreshToken,
                    });
              if (e) {
                setFase({ tipo: 'enlace-erroneo', mensaje: mensajeErrorAcceso(e) });
                return;
              }
              await siguientePaso();
            })
          }
        >
          Continuar
        </button>
      </div>
    );
  }

  if (fase.tipo === 'mfa') {
    return (
      <form
        className="max-w-md space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const codigo = String(new FormData(e.currentTarget).get('codigo') ?? '').replace(
            /\s/g,
            '',
          );
          void ejecutar(async () => {
            const { error: err } = await cliente().auth.mfa.challengeAndVerify({
              factorId: fase.factorId,
              code: codigo,
            });
            if (err) throw err;
            setFase({ tipo: 'contrasena', correo: fase.correo });
          });
        }}
      >
        <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
          Verificación en dos pasos
        </h2>
        {alerta}
        <p>
          Tu cuenta tiene activada la verificación en dos pasos. Para cambiar la contraseña, escribe
          el código de 6 cifras de tu app de autenticación.
        </p>
        <div>
          <label htmlFor="a-codigo" className="font-semibold">
            Código de 6 cifras
          </label>
          <input
            id="a-codigo"
            name="codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            required
            className={claseCampo}
          />
        </div>
        <button type="submit" className="boton boton-primario" disabled={ocupado}>
          Verificar
        </button>
      </form>
    );
  }

  return (
    <form
      className="max-w-md space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        const clave = String(datos.get('clave') ?? '');
        const repetida = String(datos.get('repetida') ?? '');
        const invalida = validarContrasena(clave, repetida);
        if (invalida) {
          setError(invalida);
          return;
        }
        void ejecutar(async () => {
          const sb = cliente();
          const { error: err } = await sb.auth.updateUser({ password: clave });
          if (err) throw err;
          // Se cierra la sesión del enlace (y cualquier otra abierta): el acceso al panel exige
          // la contraseña nueva y el segundo factor.
          await sb.auth.signOut();
          router.replace('/gestion/?activada=1');
        });
      }}
    >
      <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
        Elige tu contraseña
      </h2>
      {alerta}
      <div>
        <label htmlFor="a-correo" className="font-semibold">
          Cuenta
        </label>
        <input
          id="a-correo"
          name="correo"
          type="email"
          autoComplete="username"
          readOnly
          value={fase.correo}
          className={claseCampo}
        />
      </div>
      <p id="a-requisitos">
        Mínimo {CONTRASENA_MIN} caracteres. Te recomendamos una frase de varias palabras que
        recuerdes bien y que no uses en ningún otro sitio. No la compartas con nadie.
      </p>
      <div>
        <label htmlFor="a-clave" className="font-semibold">
          Contraseña nueva
        </label>
        <input
          id="a-clave"
          name="clave"
          type={mostrar ? 'text' : 'password'}
          autoComplete="new-password"
          minLength={CONTRASENA_MIN}
          required
          aria-describedby="a-requisitos"
          className={claseCampo}
        />
      </div>
      <div>
        <label htmlFor="a-repetida" className="font-semibold">
          Repite la contraseña nueva
        </label>
        <input
          id="a-repetida"
          name="repetida"
          type={mostrar ? 'text' : 'password'}
          autoComplete="new-password"
          minLength={CONTRASENA_MIN}
          required
          className={claseCampo}
        />
      </div>
      <div className="flex min-h-11 items-center gap-3">
        <input
          id="a-mostrar"
          type="checkbox"
          className="size-6"
          checked={mostrar}
          onChange={(e) => setMostrar(e.target.checked)}
        />
        <label htmlFor="a-mostrar">Mostrar las contraseñas</label>
      </div>
      <button type="submit" className="boton boton-primario" disabled={ocupado}>
        Guardar la contraseña
      </button>
    </form>
  );
}
