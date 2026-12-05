import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import jsxA11y from 'eslint-plugin-jsx-a11y';

/**
 * eslint-config-next ya registra el plugin jsx-a11y; aquí solo se elevan sus reglas
 * al conjunto "strict" (no se vuelve a registrar el plugin para evitar conflictos).
 */
const a11yStrictRules = jsxA11y.flatConfigs.strict.rules;

const config = [
  ...nextVitals,
  ...nextTs,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      ...a11yStrictRules,
      'jsx-a11y/no-autofocus': 'error',
    },
  },
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      'out/**',
      'playwright-report/**',
      'test-results/**',
      'next-env.d.ts',
      '.claude/**',
    ],
  },
];

export default config;
