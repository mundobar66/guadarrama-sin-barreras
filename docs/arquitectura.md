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

## Capa de datos (F1, implementada y probada en local; sin proyecto real de Supabase)

- Migraciones SQL versionadas en `supabase/migrations/` (`AAAAMMDDHHMMSS_nombre.sql`).
- Esquema privado `gsb` (tablas) y esquema `api` (funciones RPC), el único que se expone.
- Escritura solo mediante funciones `SECURITY DEFINER`; RLS en todas las tablas.
- Detalle: [`modelo-de-datos.md`](modelo-de-datos.md), [`permisos.md`](permisos.md),
  [`seguridad.md`](seguridad.md) y ADR-0009 a ADR-0014.

## Mapa público (F2, implementado)

- `src/components/incidencias/`:
  - `ExploradorIncidencias`: carga, filtros, recuento, leyenda, mapa y listado;
  - `MapaIncidencias` (Leaflet, solo cliente) y `MapaCargable` (`next/dynamic`, `ssr: false`);
  - `ListadoIncidencias`, el **equivalente accesible** del mapa;
  - `FichaIncidencia` (`/incidencia/?id=`);
  - `FiltrosIncidencias`, `Leyenda` e `IconoEstado`.
- `src/lib/incidencias/`: cliente de la API RPC con validación de respuestas (`api.ts`), filtros,
  catálogos (coherentes con las migraciones, con su prueba correspondiente) y formato de fechas.
- `src/config/datos.ts`: URL y clave pública de Supabase (`NEXT_PUBLIC_*`). Sin configurar, el
  mapa se muestra vacío con un aviso.
- Detalle en ADR-0015 a ADR-0017.

## Prevista (fases F3–F6, no implementada)

```
Navegador
  ├─ teselas ─────────────> OpenStreetMap (atribución obligatoria)
  ├─ lectura pública ─────> Supabase PostgREST: funciones RPC del esquema `api` (F1)
  ├─ envío anónimo ───────> Edge Function `enviar-incidencia`
  │                          Turnstile + honeypot + límite por IP con hash
  │                          → inserción con service role
  │                          → URL firmadas para subir a cuarentena
  ├─ procesado de fotos ──> Edge Function (entorno de confianza): validar el tipo real del archivo,
  │                          recodificar, quitar metadatos y redimensionar ANTES de publicar
  └─ panel de gestión ────> Supabase Auth + MFA (TOTP), roles administrador/moderador, RLS
```

Puntos de seguridad que ya se han tenido en cuenta (ver `docs/requisitos.md`):

- **Lectura pública:** funciones `SECURITY DEFINER` del esquema `api` con columnas y filas acotadas
  de forma explícita (implementado en F1, con pruebas).
- **Seguimiento:** código privado aleatorio de 128 bits, separado del código público secuencial.
  Solo se guarda su hash (implementado en F1).
- **Panel:** toda operación del equipo exige `aal2` (MFA) (implementado en F1; la interfaz, en F4).
