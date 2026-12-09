'use client';

import { EquipoAdministracion } from './EquipoAdministracion';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { equipoActivado } from '@/config/gestion';
import { MENSAJE_RECUPERACION_ENVIADA } from '@/lib/gestion/acceso';
import { clienteGestion, urlActivacion } from '@/lib/gestion/cliente';
import {
  COMENTARIO_MIN,
  ESTADOS_PUBLICOS,
  MOTIVO_RETIRADA_MIN,
  codigoConfirmado,
  esFuncionInexistente,
  nombreEstado,
  rutasPublicas,
} from '@/lib/gestion/moderacion';
import { mensajeErrorGestion } from '@/lib/gestion/seguimiento';
import SeguimientoPublicada from './SeguimientoPublicada';
import { nombreCategoria } from '@/lib/incidencias/catalogos';
import { fechaLegible } from '@/lib/incidencias/formato';

/**
 * Panel de moderación. Seguridad (ver docs/seguridad.md):
 *   · sesión en sessionStorage (se cierra al cerrar el navegador)
 *   · segundo factor TOTP obligatorio: sin aal2 la base de datos rechaza toda operación
 *   · el rol se comprueba en la base de datos (api.mi_perfil); la interfaz solo lo refleja
 *   · la contraseña se crea o se restablece en /gestion/activar/ con un enlace por correo
 *     (GSB-065); la respuesta a «¿Has olvidado…?» es la misma exista o no la cuenta
 */

type Pendiente = {
  id: string;
  codigo_publico: string;
  estado?: string;
  actualizada_en?: string;
  titulo: string;
  descripcion: string;
  lat: number;
  lng: number;
  referencia_lugar: string | null;
  categorias: string[];
  perfiles_afectados: string[];
  foto_no_aportada: boolean;
  motivo_sin_foto: string | null;
  fotos_pendientes: number;
  creada_en: string;
};

type FotoModeracion = {
  id: string;
  estado_moderacion: 'pendiente' | 'aprobada' | 'rechazada';
  ruta_cuarentena: string;
  texto_alternativo: string | null;
  motivo_rechazo: string | null;
};

type Fase =
  | { tipo: 'cargando' }
  | { tipo: 'acceso' }
  | { tipo: 'recuperar' }
  | { tipo: 'mfa-alta'; factorId: string; qr: string; secreto: string }
  | { tipo: 'mfa-codigo'; factorId: string }
  | { tipo: 'sin-rol' }
  | { tipo: 'bandeja'; rol: string };

const claseCampo =
  'mt-1 block min-h-11 w-full rounded-md border-2 border-borde bg-blanco px-3 py-2 text-base text-tinta';

const mensajeError = mensajeErrorGestion;
const cliente = clienteGestion;

/**
 * Borra de «fotos-publicas» los archivos que ya no deben ser públicos (P-34 y retirada). La base
 * de datos solo lo permite si la foto está rechazada (migración 20261205100000). Devuelve las
 * rutas que NO se han podido borrar.
 */
async function retirarArchivosPublicos(rutas: string[]): Promise<string[]> {
  if (rutas.length === 0) return [];
  const { data } = await cliente().storage.from('fotos-publicas').remove(rutas);
  const borradas = new Set((data ?? []).map((o) => o.name));
  return rutas.filter((r) => !borradas.has(r));
}

const avisoArchivos = (pendientes: string[]) =>
  pendientes.length === 0
    ? ''
    : ` Atención: no se han podido retirar ${pendientes.length} archivo(s) del almacenamiento público; avisa a la administración técnica.`;

const MENSAJE_SIN_MIGRACION =
  'La retirada todavía no está disponible en el servidor: falta aplicar la migración 20261205100000 (P-34 y retirada).';

export default function PanelGestion() {
  const [fase, setFase] = useState<Fase>({ tipo: 'cargando' });
  const [error, setError] = useState('');
  // Vuelta desde /gestion/activar/ tras guardar la contraseña (el panel solo se monta en el navegador).
  const [aviso, setAviso] = useState(() =>
    new URLSearchParams(window.location.search).get('activada') === '1'
      ? 'Contraseña guardada. Entra con tu correo y tu contraseña nueva. Si es tu primer acceso, después configurarás la verificación en dos pasos.'
      : '',
  );
  const [ocupado, setOcupado] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  const evaluar = useCallback(async () => {
    const sb = cliente();
    const { data: sesion } = await sb.auth.getSession();
    if (!sesion.session) return setFase({ tipo: 'acceso' });
    const { data: nivel } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (nivel?.currentLevel !== 'aal2') {
      const { data: factores } = await sb.auth.mfa.listFactors();
      const verificado = factores?.totp.find((f) => f.status === 'verified');
      if (verificado) return setFase({ tipo: 'mfa-codigo', factorId: verificado.id });
      // Alta del segundo factor (se eliminan altas a medias anteriores).
      for (const f of factores?.all ?? []) {
        if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: e } = await sb.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `gsb-${Date.now()}`,
      });
      if (e || !data) throw e ?? new Error('No se ha podido iniciar el alta del segundo factor.');
      return setFase({
        tipo: 'mfa-alta',
        factorId: data.id,
        qr: data.totp.qr_code,
        secreto: data.totp.secret,
      });
    }
    const { data: perfil, error: e } = await sb.rpc('mi_perfil');
    if (e) throw e;
    const fila = (perfil as { rol: string | null }[] | null)?.[0];
    if (!fila?.rol) return setFase({ tipo: 'sin-rol' });
    setFase({ tipo: 'bandeja', rol: fila.rol });
  }, []);

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    void (async () => {
      try {
        await evaluar();
      } catch (e) {
        setError(mensajeError(e));
        setFase({ tipo: 'acceso' });
      }
    })();
  }, [evaluar]);

  useEffect(() => {
    if (fase.tipo !== 'cargando') titulo.current?.focus();
  }, [fase.tipo]);

  async function ejecutar(fn: () => Promise<void>) {
    setOcupado(true);
    setError('');
    setAviso('');
    try {
      await fn();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setOcupado(false);
    }
  }

  async function salir() {
    await cliente().auth.signOut();
    setFase({ tipo: 'acceso' });
  }

  const alertas = (
    <>
      <div
        role="alert"
        className={
          error ? 'rounded-md border-2 border-error-texto bg-error-fondo p-3 text-error-texto' : ''
        }
      >
        {error}
      </div>
      <p role="status" className="font-semibold">
        {aviso}
      </p>
    </>
  );

  if (fase.tipo === 'cargando') return <p role="status">Comprobando la sesión…</p>;

  if (fase.tipo === 'acceso') {
    return (
      <form
        className="max-w-md space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const datos = new FormData(e.currentTarget);
          void ejecutar(async () => {
            const { error: err } = await cliente().auth.signInWithPassword({
              email: String(datos.get('correo') ?? ''),
              password: String(datos.get('clave') ?? ''),
            });
            if (err) throw err;
            await evaluar();
          });
        }}
      >
        <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
          Acceso del equipo de moderación
        </h2>
        {alertas}
        <div>
          <label htmlFor="g-correo" className="font-semibold">
            Correo electrónico
          </label>
          <input
            id="g-correo"
            name="correo"
            type="email"
            autoComplete="username"
            required
            className={claseCampo}
          />
        </div>
        <div>
          <label htmlFor="g-clave" className="font-semibold">
            Contraseña
          </label>
          <input
            id="g-clave"
            name="clave"
            type="password"
            autoComplete="current-password"
            required
            className={claseCampo}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="boton boton-primario" disabled={ocupado}>
            Entrar
          </button>
          <button
            type="button"
            className="boton boton-secundario"
            onClick={() => {
              setError('');
              setAviso('');
              setFase({ tipo: 'recuperar' });
            }}
          >
            ¿Has olvidado la contraseña o no la has creado todavía?
          </button>
        </div>
      </form>
    );
  }

  if (fase.tipo === 'recuperar') {
    return (
      <form
        className="max-w-md space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const correo = String(new FormData(e.currentTarget).get('correo') ?? '').trim();
          void ejecutar(async () => {
            const { error: err } = await cliente().auth.resetPasswordForEmail(correo, {
              redirectTo: urlActivacion(),
            });
            // Solo se informa de los errores que no revelan si la cuenta existe.
            if (err && (err.status === 429 || /rate.limit/i.test(err.code ?? ''))) throw err;
            setAviso(MENSAJE_RECUPERACION_ENVIADA);
          });
        }}
      >
        <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
          Crear o restablecer la contraseña
        </h2>
        {alertas}
        <p>
          Escribe el correo de tu cuenta del equipo. Te enviaremos un enlace para elegir tu
          contraseña. Sirve también para el primer acceso si todavía no la has creado.
        </p>
        <div>
          <label htmlFor="g-correo-recuperar" className="font-semibold">
            Correo electrónico
          </label>
          <input
            id="g-correo-recuperar"
            name="correo"
            type="email"
            autoComplete="username"
            required
            className={claseCampo}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="boton boton-primario" disabled={ocupado}>
            Enviar el enlace
          </button>
          <button
            type="button"
            className="boton boton-secundario"
            onClick={() => {
              setError('');
              setAviso('');
              setFase({ tipo: 'acceso' });
            }}
          >
            Volver al acceso
          </button>
        </div>
      </form>
    );
  }

  if (fase.tipo === 'mfa-alta' || fase.tipo === 'mfa-codigo') {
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
            await evaluar();
          });
        }}
      >
        <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
          Verificación en dos pasos
        </h2>
        {alertas}
        {fase.tipo === 'mfa-alta' ? (
          <div className="space-y-3">
            <p>
              Es tu primer acceso. Añade esta cuenta a tu app de autenticación (Google
              Authenticator, Microsoft Authenticator…) escaneando el código QR o escribiendo la
              clave.
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element -- QR generado por Supabase (data:) */}
            <img
              src={fase.qr}
              alt="Código QR para la app de autenticación (la misma clave aparece escrita debajo)"
              width={200}
              height={200}
              className="bg-blanco p-2"
            />
            <p>
              Clave: <code className="font-mono break-all">{fase.secreto}</code>
            </p>
          </div>
        ) : (
          <p>Escribe el código de 6 cifras de tu app de autenticación.</p>
        )}
        <div>
          <label htmlFor="g-codigo" className="font-semibold">
            Código de 6 cifras
          </label>
          <input
            id="g-codigo"
            name="codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            required
            className={claseCampo}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="boton boton-primario" disabled={ocupado}>
            Verificar
          </button>
          <button type="button" className="boton boton-secundario" onClick={() => void salir()}>
            Cerrar sesión
          </button>
        </div>
      </form>
    );
  }

  if (fase.tipo === 'sin-rol') {
    return (
      <div className="space-y-4">
        <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
          Sin permisos
        </h2>
        <p>Tu cuenta no pertenece al equipo de moderación. Contacta con la administración.</p>
        <button type="button" className="boton boton-secundario" onClick={() => void salir()}>
          Cerrar sesión
        </button>
      </div>
    );
  }

  return (
    <Bandeja
      titulo={titulo}
      rol={fase.rol}
      alertas={alertas}
      ocupado={ocupado}
      ejecutar={ejecutar}
      setAviso={setAviso}
      salir={() => void salir()}
    />
  );
}

function Bandeja({
  titulo,
  rol,
  alertas,
  ocupado,
  ejecutar,
  setAviso,
  salir,
}: {
  titulo: React.RefObject<HTMLHeadingElement | null>;
  rol: string;
  alertas: React.ReactNode;
  ocupado: boolean;
  ejecutar: (fn: () => Promise<void>) => Promise<void>;
  setAviso: (t: string) => void;
  salir: () => void;
}) {
  const [vista, setVista] = useState<'pendientes' | 'publicadas'>('pendientes');
  const [lista, setLista] = useState<Pendiente[] | null>(null);
  const [version, setVersion] = useState(0);
  const esAdmin = rol === 'administrador';

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const estados = vista === 'pendientes' ? ['pendiente_revision'] : [...ESTADOS_PUBLICOS];
      const respuestas = await Promise.all(
        estados.map((e) => cliente().rpc('bandeja_moderacion', { p_estado: e, p_limite: 100 })),
      );
      const filas = respuestas.flatMap((r) => (r.error ? [] : ((r.data as Pendiente[]) ?? [])));
      if (vivo) setLista(filas);
    })();
    return () => {
      vivo = false;
    };
  }, [version, vista]);

  const recargar = () => setVersion((v) => v + 1);
  const cambiarVista = (v: 'pendientes' | 'publicadas') => {
    if (v === vista) return;
    setLista(null);
    setAviso('');
    setVista(v);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={titulo} tabIndex={-1} className="text-2xl font-bold text-azul-900">
          {vista === 'pendientes' ? 'Incidencias pendientes de revisión' : 'Incidencias publicadas'}
        </h2>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="boton boton-secundario" onClick={recargar}>
            Actualizar
          </button>
          <button type="button" className="boton boton-secundario" onClick={salir}>
            Cerrar sesión
          </button>
        </div>
      </div>
      <nav aria-label="Listas del panel" className="flex flex-wrap gap-3">
        <button
          type="button"
          className="boton boton-secundario"
          aria-pressed={vista === 'pendientes'}
          onClick={() => cambiarVista('pendientes')}
        >
          Pendientes de revisión
        </button>
        <button
          type="button"
          className="boton boton-secundario"
          aria-pressed={vista === 'publicadas'}
          onClick={() => cambiarVista('publicadas')}
        >
          Publicadas
        </button>
      </nav>
      <p className="text-tinta-suave">
        Rol: {rol}.{' '}
        {vista === 'pendientes'
          ? 'Nada se publica sin tu decisión.'
          : `Los cambios de estado, actuaciones, comprobaciones y consultas de contacto quedan registrados a tu nombre.${esAdmin ? ' Retirar una publicación es excepcional.' : ''}`}
      </p>
      {alertas}
      {lista === null ? (
        <p role="status">Cargando…</p>
      ) : lista.length === 0 ? (
        <p>
          {vista === 'pendientes'
            ? 'No hay incidencias pendientes.'
            : 'No hay incidencias publicadas.'}
        </p>
      ) : (
        <ol className="space-y-8">
          {lista.map((inc) => (
            <li key={inc.id}>
              {vista === 'pendientes' ? (
                <FichaModeracion
                  inc={inc}
                  ocupado={ocupado}
                  ejecutar={ejecutar}
                  setAviso={setAviso}
                  alTerminar={recargar}
                />
              ) : (
                <FichaPublicada
                  inc={inc}
                  esAdmin={esAdmin}
                  ocupado={ocupado}
                  ejecutar={ejecutar}
                  setAviso={setAviso}
                  alTerminar={recargar}
                />
              )}
            </li>
          ))}
        </ol>
      )}
      {esAdmin && equipoActivado ? (
        <EquipoAdministracion ocupado={ocupado} ejecutar={ejecutar} setAviso={setAviso} />
      ) : null}
    </div>
  );
}

function FichaPublicada({
  inc,
  esAdmin,
  ocupado,
  ejecutar,
  setAviso,
  alTerminar,
}: {
  inc: Pendiente;
  esAdmin: boolean;
  ocupado: boolean;
  ejecutar: (fn: () => Promise<void>) => Promise<void>;
  setAviso: (t: string) => void;
  alTerminar: () => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [codigo, setCodigo] = useState('');
  const campoMotivo = useRef<HTMLInputElement>(null);
  const idBase = `pub-${inc.id}`;
  const lista =
    motivo.trim().length >= MOTIVO_RETIRADA_MIN && codigoConfirmado(codigo, inc.codigo_publico);

  useEffect(() => {
    if (abierta) campoMotivo.current?.focus();
  }, [abierta]);

  return (
    <article aria-labelledby={`${idBase}-t`} className="rounded-lg border-2 border-borde-suave p-4">
      <h3 id={`${idBase}-t`} className="text-xl font-bold text-azul-900">
        {inc.titulo}
      </h3>
      <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold">Código</dt>
        <dd>{inc.codigo_publico}</dd>
        <dt className="font-semibold">Estado</dt>
        <dd>{nombreEstado(inc.estado ?? 'publicada')}</dd>
        <dt className="font-semibold">Recibida</dt>
        <dd>{fechaLegible(inc.creada_en)}</dd>
      </dl>
      <p className="mt-2">
        <Link href={`/incidencia/?id=${encodeURIComponent(inc.codigo_publico)}`}>
          Ver la ficha pública<span className="sr-only"> de {inc.codigo_publico}</span>
        </Link>
      </p>
      <SeguimientoPublicada
        inc={inc}
        ocupado={ocupado}
        ejecutar={ejecutar}
        setAviso={setAviso}
        alTerminar={alTerminar}
      />
      {!esAdmin ? null : !abierta ? (
        <button
          type="button"
          className="boton boton-secundario mt-3"
          onClick={() => setAbierta(true)}
        >
          Retirar de la publicación<span className="sr-only"> {inc.codigo_publico}</span>
        </button>
      ) : (
        <fieldset className="mt-4 space-y-3 rounded-md border-2 border-error-texto p-3">
          <legend className="px-1 font-bold">Retirar {inc.codigo_publico} de la publicación</legend>
          <p>
            La incidencia dejará de verse en el mapa y en el listado, sus fotografías se retirarán
            del almacenamiento público y quedará como «rechazada». La retirada queda registrada a tu
            nombre, con el motivo, en el historial y en la auditoría.
          </p>
          <div>
            <label htmlFor={`${idBase}-motivo`} className="font-semibold">
              Motivo de la retirada (mínimo {MOTIVO_RETIRADA_MIN} caracteres)
            </label>
            <input
              ref={campoMotivo}
              id={`${idBase}-motivo`}
              className={claseCampo}
              value={motivo}
              maxLength={900}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor={`${idBase}-codigo`} className="font-semibold">
              Para confirmar, escribe el código {inc.codigo_publico}
            </label>
            <input
              id={`${idBase}-codigo`}
              className={claseCampo}
              value={codigo}
              autoComplete="off"
              onChange={(e) => setCodigo(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="boton boton-primario"
              disabled={ocupado || !lista}
              onClick={() =>
                void ejecutar(async () => {
                  const { data, error } = await cliente().rpc('retirar_publicacion', {
                    p_incidencia: inc.id,
                    p_motivo: motivo.trim(),
                  });
                  if (error) {
                    if (esFuncionInexistente(error)) throw new Error(MENSAJE_SIN_MIGRACION);
                    throw error;
                  }
                  const rutas = ((data as { ruta_publica: string }[] | null) ?? []).map(
                    (f) => f.ruta_publica,
                  );
                  const fallidas = await retirarArchivosPublicos(rutas);
                  setAviso(
                    `Incidencia ${inc.codigo_publico} retirada de la publicación.${avisoArchivos(fallidas)}`,
                  );
                  alTerminar();
                })
              }
            >
              Confirmar la retirada
            </button>
            <button
              type="button"
              className="boton boton-secundario"
              onClick={() => {
                setAbierta(false);
                setMotivo('');
                setCodigo('');
              }}
            >
              Cancelar
            </button>
          </div>
        </fieldset>
      )}
    </article>
  );
}

function FichaModeracion({
  inc,
  ocupado,
  ejecutar,
  setAviso,
  alTerminar,
}: {
  inc: Pendiente;
  ocupado: boolean;
  ejecutar: (fn: () => Promise<void>) => Promise<void>;
  setAviso: (t: string) => void;
  alTerminar: () => void;
}) {
  const [fotos, setFotos] = useState<FotoModeracion[]>([]);
  // null = cargando; true = cargadas sin error; false = error al cargarlas.
  const [fotosCargadas, setFotosCargadas] = useState<boolean | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  const [comentario, setComentario] = useState('');
  const [confirmando, setConfirmando] = useState(false);
  const [codigoEscrito, setCodigoEscrito] = useState('');
  const campoConfirmacion = useRef<HTMLInputElement>(null);
  const idBase = `inc-${inc.id}`;

  useEffect(() => {
    if (confirmando) campoConfirmacion.current?.focus();
  }, [confirmando]);

  const cancelarConfirmacion = () => {
    setConfirmando(false);
    setCodigoEscrito('');
  };

  useEffect(() => {
    let vivo = true;
    const creadas: string[] = [];
    void (async () => {
      const sb = cliente();
      const { data, error } = await sb.rpc('fotos_moderacion', { p_incidencia: inc.id });
      if (error) {
        if (vivo) setFotosCargadas(false);
        return;
      }
      const lista = (data as FotoModeracion[] | null) ?? [];
      const mapa: Record<string, string> = {};
      for (const f of lista) {
        const { data: blob } = await sb.storage
          .from('fotos-cuarentena')
          .download(f.ruta_cuarentena);
        if (blob) {
          mapa[f.id] = URL.createObjectURL(blob);
          creadas.push(mapa[f.id]!);
        }
      }
      if (vivo) {
        setFotos(lista);
        setUrls(mapa);
        setFotosCargadas(true);
      }
    })();
    return () => {
      vivo = false;
      creadas.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [inc.id, version]);

  const aprobadas = fotos.filter((f) => f.estado_moderacion === 'aprobada').length;
  // Mientras no se hayan cargado las fotos, se usa el recuento de la bandeja: nunca se ofrece
  // «Publicar sin fotografías» con fotos pendientes que aún no se ven.
  const pendientes =
    fotosCargadas === true
      ? fotos.filter((f) => f.estado_moderacion === 'pendiente').length
      : Math.max(inc.fotos_pendientes, 0);
  const necesitaSinFoto = aprobadas === 0 && !inc.foto_no_aportada;

  return (
    <article aria-labelledby={`${idBase}-t`} className="rounded-lg border-2 border-borde-suave p-4">
      <h3 id={`${idBase}-t`} className="text-xl font-bold text-azul-900">
        {inc.titulo}
      </h3>
      <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold">Código</dt>
        <dd>{inc.codigo_publico}</dd>
        <dt className="font-semibold">Recibida</dt>
        <dd>{fechaLegible(inc.creada_en)}</dd>
        <dt className="font-semibold">Tipo</dt>
        <dd>{inc.categorias.map(nombreCategoria).join(', ')}</dd>
        <dt className="font-semibold">Lugar</dt>
        <dd>
          {inc.referencia_lugar ?? 'Sin referencia'} ·{' '}
          <a
            href={`https://www.openstreetmap.org/?mlat=${inc.lat}&mlon=${inc.lng}#map=19/${inc.lat}/${inc.lng}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            ver en OpenStreetMap ({Number(inc.lat).toFixed(5)}, {Number(inc.lng).toFixed(5)})
            <span className="sr-only"> (se abre en una pestaña nueva)</span>
          </a>
        </dd>
        <dt className="font-semibold">Descripción</dt>
        <dd className="whitespace-pre-line">{inc.descripcion}</dd>
        {inc.foto_no_aportada ? (
          <>
            <dt className="font-semibold">Sin foto</dt>
            <dd>{inc.motivo_sin_foto}</dd>
          </>
        ) : null}
      </dl>

      {fotos.length > 0 ? (
        <section aria-labelledby={`${idBase}-f`} className="mt-4">
          <h4 id={`${idBase}-f`} className="text-lg font-bold">
            Fotografías ({aprobadas} aprobadas, {pendientes} pendientes)
          </h4>
          <ul className="mt-2 grid gap-4 md:grid-cols-2">
            {fotos.map((f, i) => (
              <li key={f.id} className="rounded-md border border-borde-suave p-3">
                {urls[f.id] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- foto privada descargada (blob:)
                  <img
                    src={urls[f.id]}
                    alt={`Fotografía ${i + 1} recibida (pendiente de describir)`}
                    className="max-h-72 w-full rounded object-contain"
                  />
                ) : (
                  <p>No se ha podido cargar la fotografía.</p>
                )}
                <p className="mt-2 font-semibold">Estado: {f.estado_moderacion}</p>
                {f.estado_moderacion === 'pendiente' ? (
                  <FormFoto
                    foto={f}
                    n={i + 1}
                    idBase={idBase}
                    ocupado={ocupado}
                    ejecutar={ejecutar}
                    setAviso={setAviso}
                    alTerminar={() => setVersion((v) => v + 1)}
                  />
                ) : (
                  <p>{f.texto_alternativo ?? f.motivo_rechazo}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-4 space-y-3 rounded-md bg-azul-50 p-3">
        <label htmlFor={`${idBase}-c`} className="font-semibold">
          Comentario de la decisión (obligatorio, queda en el historial)
        </label>
        <input
          id={`${idBase}-c`}
          className={claseCampo}
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
        />
        {fotosCargadas === null ? (
          <p role="status">Cargando las fotografías…</p>
        ) : fotosCargadas === false ? (
          <p role="alert">
            No se han podido cargar las fotografías. Recarga la página antes de publicar.
          </p>
        ) : pendientes > 0 ? (
          <p>Modera primero las fotografías pendientes.</p>
        ) : null}
        {confirmando ? (
          <fieldset className="space-y-3 rounded-md border-2 border-azul-700 bg-blanco p-3">
            <legend className="px-1 font-bold">
              Confirmar la publicación de {inc.codigo_publico}
            </legend>
            <p>
              La incidencia aparecerá en el mapa público
              {necesitaSinFoto ? ' sin fotografías' : ' con sus fotografías aprobadas'}. Después
              solo la administración podrá retirarla, y quedará registrado.
            </p>
            <div>
              <label htmlFor={`${idBase}-conf`} className="font-semibold">
                Para confirmar, escribe el código {inc.codigo_publico}
              </label>
              <input
                ref={campoConfirmacion}
                id={`${idBase}-conf`}
                className={claseCampo}
                value={codigoEscrito}
                autoComplete="off"
                onChange={(e) => setCodigoEscrito(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                className="boton boton-primario"
                disabled={ocupado || !codigoConfirmado(codigoEscrito, inc.codigo_publico)}
                onClick={() =>
                  void ejecutar(async () => {
                    const sb = cliente();
                    if (necesitaSinFoto) {
                      const { error } = await sb.rpc('marcar_sin_foto', {
                        p_incidencia: inc.id,
                        p_motivo: 'Publicada sin fotografías aprobadas',
                      });
                      if (error) throw error;
                    }
                    const { error } = await sb.rpc('cambiar_estado', {
                      p_incidencia: inc.id,
                      p_estado: 'publicada',
                      p_comentario: comentario.trim(),
                    });
                    if (error) throw error;
                    setAviso(`Incidencia ${inc.codigo_publico} publicada en el mapa.`);
                    alTerminar();
                  })
                }
              >
                Confirmar la publicación
              </button>
              <button
                type="button"
                className="boton boton-secundario"
                onClick={cancelarConfirmacion}
              >
                Cancelar
              </button>
            </div>
          </fieldset>
        ) : (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="boton boton-primario"
              disabled={
                ocupado ||
                fotosCargadas !== true ||
                pendientes > 0 ||
                comentario.trim().length < COMENTARIO_MIN
              }
              onClick={() => setConfirmando(true)}
            >
              {necesitaSinFoto ? 'Publicar sin fotografías' : 'Publicar'}{' '}
              <span className="sr-only">la incidencia {inc.codigo_publico}</span>
            </button>
            <button
              type="button"
              className="boton boton-secundario"
              disabled={ocupado || comentario.trim().length < COMENTARIO_MIN}
              onClick={() =>
                void ejecutar(async () => {
                  const sb = cliente();
                  const motivo = `Incidencia rechazada: ${comentario.trim()}`.slice(0, 1000);
                  // P-34: ninguna foto queda pendiente sin poder moderarse.
                  for (const f of fotos.filter((x) => x.estado_moderacion === 'pendiente')) {
                    const { error } = await sb.rpc('moderar_foto', {
                      p_foto: f.id,
                      p_decision: 'rechazada',
                      p_motivo: motivo,
                    });
                    if (error) throw error;
                  }
                  const { error } = await sb.rpc('cambiar_estado', {
                    p_incidencia: inc.id,
                    p_estado: 'rechazada',
                    p_comentario: comentario.trim(),
                  });
                  if (error) throw error;
                  // Las fotos ya aprobadas se copiaron al almacenamiento público: se retiran.
                  const fallidas = await retirarArchivosPublicos(rutasPublicas(fotos));
                  setAviso(`Incidencia ${inc.codigo_publico} rechazada.${avisoArchivos(fallidas)}`);
                  alTerminar();
                })
              }
            >
              Rechazar <span className="sr-only">la incidencia {inc.codigo_publico}</span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

function FormFoto({
  foto,
  n,
  idBase,
  ocupado,
  ejecutar,
  setAviso,
  alTerminar,
}: {
  foto: FotoModeracion;
  n: number;
  idBase: string;
  ocupado: boolean;
  ejecutar: (fn: () => Promise<void>) => Promise<void>;
  setAviso: (t: string) => void;
  alTerminar: () => void;
}) {
  const [alt, setAlt] = useState('');
  const [motivo, setMotivo] = useState('');
  const id = `${idBase}-foto-${n}`;
  return (
    <div className="mt-2 space-y-2">
      <label htmlFor={`${id}-alt`} className="font-semibold">
        Texto alternativo (describe la barrera que se ve; mínimo 5 caracteres)
      </label>
      <input
        id={`${id}-alt`}
        className={claseCampo}
        value={alt}
        maxLength={500}
        onChange={(e) => setAlt(e.target.value)}
      />
      <button
        type="button"
        className="boton boton-primario"
        disabled={ocupado || alt.trim().length < 5}
        onClick={() =>
          void ejecutar(async () => {
            const { error } = await cliente().functions.invoke('aprobar-foto', {
              body: { foto: foto.id, texto_alternativo: alt.trim() },
            });
            if (error) throw new Error('No se ha podido aprobar la fotografía.');
            setAviso(`Fotografía ${n} aprobada.`);
            alTerminar();
          })
        }
      >
        Aprobar <span className="sr-only">la fotografía {n}</span>
      </button>
      <label htmlFor={`${id}-motivo`} className="block font-semibold">
        Motivo del rechazo
      </label>
      <input
        id={`${id}-motivo`}
        className={claseCampo}
        value={motivo}
        maxLength={1000}
        onChange={(e) => setMotivo(e.target.value)}
      />
      <button
        type="button"
        className="boton boton-secundario"
        disabled={ocupado || motivo.trim().length < 3}
        onClick={() =>
          void ejecutar(async () => {
            const { error } = await cliente().rpc('moderar_foto', {
              p_foto: foto.id,
              p_decision: 'rechazada',
              p_motivo: motivo.trim(),
            });
            if (error) throw error;
            setAviso(`Fotografía ${n} rechazada.`);
            alTerminar();
          })
        }
      >
        Rechazar <span className="sr-only">la fotografía {n}</span>
      </button>
    </div>
  );
}
