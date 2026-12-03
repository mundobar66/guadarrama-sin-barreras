# Despliegue

## Activar GitHub Pages (acción humana, una sola vez)

Requiere permisos de administrador en el repositorio.

1. GitHub → repositorio `mundobar66/guadarrama-sin-barreras` → **Settings** → **Pages**.
2. En **Build and deployment → Source**, elegir **GitHub Actions**.
3. Fusionar en `main` la PR de F0 (cuando la dirección técnica la autorice).
4. El flujo **«Desplegar en GitHub Pages»** (`.github/workflows/deploy.yml`) se ejecuta al hacer
   push a `main`. También se puede lanzar a mano desde _Actions → Desplegar en GitHub Pages → Run workflow_.
5. Comprobar <https://mundobar66.github.io/guadarrama-sin-barreras/>.

Por defecto, el entorno `github-pages` solo acepta despliegues desde la rama `main`. Las ramas de
desarrollo **no** se publican. Para revisarlas se usa el artefacto `sitio-estatico` que genera el
flujo CI, o `npm run build && npm run serve` en local o en la nube.

### Desde un teléfono Android

La app de GitHub para Android no permite cambiar esta opción. Se hace desde el navegador:

1. Abrir **Chrome** e ir a `https://github.com/mundobar66/guadarrama-sin-barreras/settings/pages`
   (iniciar sesión si lo pide).
2. Si la página aparece recortada: menú **⋮** → marcar **«Versión para ordenador»**.
3. En **«Build and deployment»** → **«Source»**, elegir **«GitHub Actions»**. Se guarda solo.
4. Relanzar el despliegue: en _Actions_, abrir la última ejecución de **«Desplegar en GitHub Pages»**
   → **«Re-run jobs»** → **«Re-run failed jobs»**. O pedírselo a Claude en la sesión.
5. Cuando `build`, `deploy` y `verificar-publicacion` estén en verde, abrir la URL pública.

## Migración futura a dominio propio

1. Registrar el dominio (decisión y gasto de VXG; **no autorizado todavía**).
2. En `.github/workflows/deploy.yml`, cambiar `NEXT_PUBLIC_BASE_PATH` a cadena vacía (`''`).
   Hacer lo mismo en `ci.yml` para que las pruebas e2e usen la nueva ruta.
3. Añadir `public/CNAME` con el dominio.
4. Settings → Pages → **Custom domain** y activar **Enforce HTTPS**.
5. Configurar el DNS (registros `A`/`AAAA` de GitHub Pages o `CNAME` a `mundobar66.github.io`).
6. Revisar las URL de Supabase Auth (redirecciones) cuando exista el panel.

El código no contiene la ruta base escrita a mano (se usa `next/link`), así que no hace falta
cambiar nada más.
