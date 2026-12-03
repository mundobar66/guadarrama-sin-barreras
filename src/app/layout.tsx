import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AvisoDesarrollo } from '@/components/AvisoDesarrollo';
import { Cabecera } from '@/components/Cabecera';
import { EnlaceSalto } from '@/components/EnlaceSalto';
import { Pie } from '@/components/Pie';
import { lemaTexto, sitio } from '@/config/site';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: `${sitio.nombre} · ${lemaTexto}`,
    template: `%s · ${sitio.nombre}`,
  },
  description: sitio.descripcion,
  applicationName: sitio.nombre,
  // Mientras sea una versión en desarrollo no se indexa en buscadores (ADR-0007).
  robots: sitio.enDesarrollo ? { index: false, follow: false } : undefined,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // No se limita el zoom (WCAG 1.4.4).
  themeColor: '#0a2e52',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        <EnlaceSalto />
        <AvisoDesarrollo />
        <Cabecera />
        <main id="contenido" tabIndex={-1} className="flex-1">
          {children}
        </main>
        <Pie />
      </body>
    </html>
  );
}
