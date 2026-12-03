import type { NextConfig } from 'next';
import { basePath } from './src/config/base-path';

/**
 * Exportación estática para GitHub Pages (ver docs/decisiones/ADR-0001 y ADR-0003).
 * Sin servidor Next.js: no hay rutas API, Server Actions, middleware ni ISR.
 */
const nextConfig: NextConfig = {
  output: 'export',
  basePath: basePath || undefined,
  assetPrefix: basePath || undefined,
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
