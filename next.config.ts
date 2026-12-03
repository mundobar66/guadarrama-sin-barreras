import { readFileSync } from 'node:fs';
import type { NextConfig } from 'next';
import { basePath } from './src/config/base-path';

/**
 * Exportación estática para GitHub Pages (ver docs/decisiones/ADR-0001 y ADR-0003).
 * Sin servidor Next.js: no hay rutas API, Server Actions, middleware ni ISR.
 */
// Solo `npm run build:pruebas`: datos legales FICTICIOS para probar el formulario (ADR-0017).
const archivoLegalPrueba = process.env.NEXT_PUBLIC_GSB_LEGAL_PRUEBA;
const legalPrueba = archivoLegalPrueba
  ? JSON.stringify(JSON.parse(readFileSync(archivoLegalPrueba, 'utf8')))
  : '';

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_GSB_DATOS_LEGALES_PRUEBA: legalPrueba },
  output: 'export',
  basePath: basePath || undefined,
  assetPrefix: basePath || undefined,
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
