# Guadarrama sin barreras

**Detectar · Documentar · Solucionar**

Plataforma ciudadana de accesibilidad de Guadarrama. Una iniciativa de **Vecinos por Guadarrama (VXG)**.

> ⚠️ **Versión en desarrollo (0.1.0-dev).** La web todavía no recoge incidencias. Los
> contenidos son provisionales.

- URL prevista: <https://mundobar66.github.io/guadarrama-sin-barreras/> (cuando se active GitHub Pages)
- Estado: fase **F0 — Cimientos** (ver [`docs/hoja-de-ruta.md`](docs/hoja-de-ruta.md))

## Tecnología

Next.js (exportación estática) · TypeScript estricto · Tailwind CSS · GitHub Pages.
En fases posteriores: Supabase, Leaflet y OpenStreetMap.

## Puesta en marcha

Requiere Node 22.

```bash
npm ci
npm run dev        # http://localhost:3000/guadarrama-sin-barreras/
npm run check      # lint, tipos, formato, pruebas, build y e2e
```

## Documentación

| Documento                                                        | Contenido                                          |
| ---------------------------------------------------------------- | -------------------------------------------------- |
| [`CLAUDE.md`](CLAUDE.md)                                         | Instrucciones permanentes del proyecto             |
| [`docs/arquitectura.md`](docs/arquitectura.md)                   | Arquitectura implementada y prevista               |
| [`docs/requisitos.md`](docs/requisitos.md)                       | Requisitos aprobados por la dirección técnica      |
| [`docs/sistema-de-diseno.md`](docs/sistema-de-diseno.md)         | Colores, componentes y reglas de accesibilidad     |
| [`docs/pruebas.md`](docs/pruebas.md)                             | Estrategia de pruebas                              |
| [`docs/despliegue.md`](docs/despliegue.md)                       | GitHub Pages y migración a dominio propio          |
| [`docs/desarrollo-en-la-nube.md`](docs/desarrollo-en-la-nube.md) | Cómo continuar desde Claude Code en la nube        |
| [`docs/hoja-de-ruta.md`](docs/hoja-de-ruta.md)                   | Fases y estado                                     |
| [`docs/pendientes.md`](docs/pendientes.md)                       | Pendientes registrados (pruebas, marca, auditoría) |
| [`docs/decisiones/`](docs/decisiones/)                           | Registro de decisiones técnicas (ADR)              |
