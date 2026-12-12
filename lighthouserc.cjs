// Lighthouse CI (P-04, GSB-224). Se ejecuta en el CI sobre la exportación estática de pruebas.
// Solo la accesibilidad bloquea; rendimiento, buenas prácticas y SEO se registran como avisos.
// Lighthouse no acredita WCAG 2.2 AA: es una comprobación automática más.
const base = 'http://127.0.0.1:4174/guadarrama-sin-barreras';
const rutas = [
  '/',
  '/comunicar/',
  '/seguimiento/',
  '/seguimiento/recuperar/',
  '/normas/',
  '/privacidad/',
  '/accesibilidad/',
  '/aviso-legal/',
];

module.exports = {
  ci: {
    collect: {
      startServerCommand: 'node scripts/serve-static.mjs --port 4174',
      startServerReadyPattern: 'Sirviendo',
      url: rutas.map((r) => `${base}${r}`),
      numberOfRuns: 1,
      settings: {
        chromeFlags: '--headless=new --no-sandbox',
        locale: 'es',
      },
    },
    assert: {
      assertions: {
        'categories:accessibility': ['error', { minScore: 1 }],
        'categories:best-practices': ['warn', { minScore: 0.9 }],
        'categories:seo': ['warn', { minScore: 0.9 }],
        'categories:performance': ['warn', { minScore: 0.8 }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci' },
  },
};
