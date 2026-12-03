# ADR-0002 · Versiones fijadas de TypeScript, ESLint y Playwright

- **Estado:** Aceptada · **Fecha:** 03/12/2026

## Contexto

Algunas de las últimas versiones publicadas son incompatibles entre sí:

- `eslint-config-next@16.5.0` declara `typescript >=4.8.4 <6.1.0`, pero la última versión es TS 7.0.
- `eslint-plugin-jsx-a11y@6.10.2` solo admite ESLint hasta la 9.
- El entorno en la nube de Claude Code trae preinstalado Chromium para Playwright **1.63**.
  `@axe-core/playwright` arrastraba `playwright-core@1.65`, cuyos tipos de `Page` no coinciden y
  rompían la comprobación de tipos.

## Decisión

- `typescript ~6.0` (6.0.3), `eslint ^9`, `@playwright/test 1.63.0` y
  `overrides.playwright-core = 1.63.0` en `package.json`.

## Consecuencias

- Las pruebas e2e funcionan en la nube sin descargar navegadores. En CI se instala el Chromium de la 1.63.
- Hay que revisar estas fijaciones cuando `eslint-config-next` admita TS 7 o jsx-a11y admita ESLint 10.
