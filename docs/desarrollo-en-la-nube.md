# Continuar el desarrollo desde Claude Code en la nube

El proyecto puede desarrollarse por completo desde **Claude Code en la web** (claude.ai/code)
o desde la app móvil, sin necesidad de un ordenador local.

## Flujo de trabajo

1. Abrir una sesión de Claude Code en la nube sobre el repositorio `mundobar66/guadarrama-sin-barreras`.
2. Pegar la autorización de la dirección técnica (`GSB-NNN`). Claude lee `CLAUDE.md` automáticamente.
3. Claude trabaja en una rama `claude/...`, ejecuta `npm run check`, hace commit y push, y
   prepara la PR.
4. GitHub Actions (CI) vuelve a verificarlo todo en un entorno limpio.
5. Claude entrega el informe en un único bloque Markdown para trasladarlo a la dirección técnica.
6. Una persona con permisos revisa y fusiona la PR en `main`, lo que despliega en Pages.

## Detalles del entorno en la nube

- Node 22 viene preinstalado. Basta con `npm ci`.
- Chromium y Playwright 1.63 vienen preinstalados. Por eso `@playwright/test` está fijado en
  **1.63.0**. **No ejecutar `npx playwright install`** en la nube (en CI sí se ejecuta).
- El contenedor es efímero: todo lo que haya que conservar debe estar en commits enviados con push.
- Para ver la web: `npm run build && npm run serve`, que sirve en
  `http://127.0.0.1:4173/guadarrama-sin-barreras/`. Claude puede hacer capturas con Playwright.

## Base de datos local (F1)

PostgreSQL 16 está instalado en el contenedor, pero no arrancado. En cada sesión nueva:

```bash
sudo service postgresql start
sudo -u postgres psql -c "alter user postgres password 'postgres'"
npm run test:db          # pruebas de seguridad de la base de datos
npm run db:preparar      # base gsb_desarrollo con las migraciones aplicadas (opcional)
```

La contraseña `postgres` solo vale para este contenedor desechable; no es una credencial real.

## Secretos (fases futuras)

- `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` son públicas por diseño. Irán en
  _Settings → Secrets and variables → Actions → Variables_ del repositorio.
- La clave `service_role` de Supabase y la clave secreta de Turnstile van **solo** en los secretos
  de las Edge Functions de Supabase. Nunca en el repositorio ni en la configuración de la sesión
  de Claude.
- Ninguna credencial real debe pegarse en el chat.

## Si se trabaja en local (opcional)

```bash
nvm use        # Node 22 (.nvmrc)
npm ci
npx playwright install chromium   # solo la primera vez, en local
npm run check
```
