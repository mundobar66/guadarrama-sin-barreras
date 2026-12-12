'use client';

import { useEffect, useRef } from 'react';
import { claveSitioTurnstile, URL_SCRIPT_TURNSTILE } from '@/config/turnstile';

type ApiTurnstile = {
  render(
    el: HTMLElement,
    o: {
      sitekey: string;
      language: string;
      size: 'flexible';
      callback: (t: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ): string;
  reset(id: string): void;
  remove(id: string): void;
};

declare global {
  interface Window {
    turnstile?: ApiTurnstile;
  }
}

let carga: Promise<ApiTurnstile> | null = null;

function cargarTurnstile(): Promise<ApiTurnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  carga ??= new Promise((resolver, rechazar) => {
    const s = document.createElement('script');
    s.src = URL_SCRIPT_TURNSTILE;
    s.async = true;
    s.onload = () =>
      window.turnstile ? resolver(window.turnstile) : rechazar(new Error('turnstile'));
    s.onerror = () => {
      carga = null;
      rechazar(new Error('turnstile'));
    };
    document.head.appendChild(s);
  });
  return carga;
}

/**
 * Comprobación antirrobots de Cloudflare Turnstile (solo se monta si está activada). Suele
 * resolverse sola; si pide interacción, Cloudflare ofrece un reto accesible. `reinicio` obliga a
 * pedir un testigo nuevo (cada testigo solo vale para un envío).
 */
export function Turnstile({
  onTestigo,
  reinicio = 0,
}: {
  onTestigo: (testigo: string | null) => void;
  reinicio?: number;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const aviso = useRef(onTestigo);
  useEffect(() => {
    aviso.current = onTestigo;
  }, [onTestigo]);

  useEffect(() => {
    let vigente = true;
    cargarTurnstile().then(
      (api) => {
        if (!vigente || !contenedor.current || id.current) return;
        id.current = api.render(contenedor.current, {
          sitekey: claveSitioTurnstile,
          language: 'es',
          size: 'flexible',
          callback: (t) => aviso.current(t),
          'expired-callback': () => aviso.current(null),
          'error-callback': () => aviso.current(null),
        });
      },
      () => aviso.current(null),
    );
    return () => {
      vigente = false;
      if (id.current) window.turnstile?.remove(id.current);
      id.current = null;
    };
  }, []);

  useEffect(() => {
    if (reinicio > 0 && id.current) {
      aviso.current(null);
      window.turnstile?.reset(id.current);
    }
  }, [reinicio]);

  return (
    <div data-testid="turnstile">
      <p className="text-sm">Comprobación de seguridad contra envíos automáticos:</p>
      <div ref={contenedor} className="mt-1 min-h-16" />
    </div>
  );
}
