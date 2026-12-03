# Arquitectura

## Implementada en F0

```
Navegador ──> GitHub Pages ──> HTML/CSS/JS estático (Next.js, output: 'export')
```

```
src/
  app/
    layout.tsx              Esqueleto común: enlace de salto, aviso de desarrollo, cabecera, <main>, pie
    page.tsx                Portada provisional (presentación, espacio del mapa, "Cómo funcionará")
    proyecto/page.tsx       Página provisional
    como-participar/page.tsx
    accesibilidad/page.tsx  Situación de accesibilidad (sin declarar conformidad)
    not-found.tsx           404 (se exporta como 404.html, que GitHub Pages sirve automáticamente)
    globals.css             Tokens de diseño (Tailwind v4 @theme) y estilos base accesibles
  components/
    EnlaceSalto.tsx         "Saltar al contenido principal"
    AvisoDesarrollo.tsx     Franja "Versión en desarrollo"
    Cabecera.tsx            Hueco del logo + nombre + lema + navegación
    NavegacionPrincipal.tsx Menú adaptable (botón de divulgación por debajo de 1024 px)
    Pie.tsx                 Pie de página (zona oscura, foco amarillo)
    LogoReservado.tsx       Espacio reservado para el logotipo oficial de VXG
    MapaReservado.tsx       Espacio reservado para el mapa (F2)
    PaginaProvisional.tsx   Plantilla de páginas con contenido pendiente
  config/
    site.ts                 Nombre, lema, versión, fase y navegación
    base-path.ts            Ruta base desde NEXT_PUBLIC_BASE_PATH
  lib/
    rutas.ts                Comparación de rutas (aria-current)
    contraste.ts            Cálculo de contraste WCAG
scripts/serve-static.mjs    Servidor local que imita GitHub Pages (ruta base + 404.html)
tests/unit/                 Vitest + Testing Library
tests/e2e/                  Playwright + axe-core (escritorio y móvil)
.github/workflows/ci.yml    Integración continua
.github/workflows/deploy.yml Despliegue en Pages (solo desde main)
```

### Restricciones de la exportación estática

- No hay rutas API, Server Actions, middleware, ISR ni `cookies()`/`headers()`.
- Las imágenes van con `images.unoptimized: true`.
- Las rutas dinámicas se resuelven en el navegador con parámetros de consulta.
- `trailingSlash: true` genera `ruta/index.html`, compatible con Pages.
- `basePath` y `assetPrefix` salen de `NEXT_PUBLIC_BASE_PATH`.

## Prevista (fases F1–F6, no implementada)

```
Navegador
  ├─ teselas ─────────────> OpenStreetMap (atribución obligatoria)
  ├─ lectura pública ─────> Supabase PostgREST: vista pública (security_invoker) / RPC restringida
  ├─ envío anónimo ───────> Edge Function `enviar-incidencia`
  │                          Turnstile + honeypot + límite por IP con hash
  │                          → inserción con service role
  │                          → URL firmadas para subir a cuarentena
  ├─ procesado de fotos ──> Edge Function (entorno de confianza): validar el tipo real del archivo,
  │                          recodificar, quitar metadatos y redimensionar ANTES de publicar
  └─ panel de gestión ────> Supabase Auth + MFA (TOTP), roles administrador/moderador, RLS
```

Puntos de seguridad que ya se han tenido en cuenta (ver `docs/requisitos.md`):

- **Vistas públicas:** se crearán con `security_invoker = true` o como funciones `SECURITY DEFINER`
  con columnas y filas acotadas de forma explícita. Habrá pruebas que comprueben que no se puede
  eludir RLS.
- **Seguimiento:** habrá un código privado aleatorio (≥128 bits) separado del código público
  secuencial. Solo se guarda su hash.
- **Panel:** RLS que exige `aal2` (MFA) para cualquier operación del panel.
