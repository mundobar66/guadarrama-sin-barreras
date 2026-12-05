/**
 * Configuración general del sitio. Fuente única para nombre, lema, versión y navegación.
 */
export const sitio = {
  nombre: 'Guadarrama sin barreras',
  lema: ['Detectar', 'Documentar', 'Solucionar'] as const,
  descripcion:
    'Plataforma ciudadana de accesibilidad de Guadarrama. Una iniciativa de Vecinos por Guadarrama.',
  promotor: 'Vecinos por Guadarrama',
  promotorSiglas: 'VXG',
  version: '0.3.0-dev',
  fase: 'F3 — Comunicación y moderación',
  enDesarrollo: true,
  repositorio: 'https://github.com/mundobar66/guadarrama-sin-barreras',
} as const;

export const lemaTexto = sitio.lema.join(' · ');

export type EnlaceNavegacion = { href: string; texto: string };

/** Navegación principal. Solo se enlazan páginas que existen. */
export const navegacionPrincipal: readonly EnlaceNavegacion[] = [
  { href: '/', texto: 'Inicio' },
  { href: '/proyecto/', texto: 'El proyecto' },
  { href: '/comunicar/', texto: 'Comunicar una barrera' },
  { href: '/seguimiento/', texto: 'Consultar mi incidencia' },
  { href: '/como-participar/', texto: 'Cómo participar' },
  { href: '/accesibilidad/', texto: 'Accesibilidad' },
];

/** Enlaces del pie de página (información y textos legales). */
export const navegacionPie: readonly EnlaceNavegacion[] = [
  { href: '/proyecto/', texto: 'El proyecto' },
  { href: '/normas/', texto: 'Normas de publicación' },
  { href: '/accesibilidad/', texto: 'Accesibilidad' },
  { href: '/privacidad/', texto: 'Privacidad' },
  { href: '/aviso-legal/', texto: 'Aviso legal' },
];
