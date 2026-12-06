# Guadarrama sin barreras

**Detectar · Documentar · Solucionar**

Plataforma ciudadana de accesibilidad de Guadarrama. Una iniciativa de **Vecinos por Guadarrama (VXG)**.

> ⚠️ **Versión en desarrollo (0.2.0-dev).** La web todavía no recoge incidencias. Los
> contenidos son provisionales.

- Web publicada: <https://barreras.vecinosporguadarrama.es/> (la dirección anterior de GitHub Pages redirige aquí)
- Estado: F0 y F1 cerradas; **F2 — Mapa público** en revisión (ver [`docs/hoja-de-ruta.md`](docs/hoja-de-ruta.md))

## Tecnología

Next.js (exportación estática) · TypeScript estricto · Tailwind CSS · GitHub Pages.
Capa de datos (F1): migraciones SQL para Supabase/PostgreSQL con RLS, probadas en local.
Mapa público (F2): Leaflet y OpenStreetMap, con listado accesible equivalente.
Pendiente: conexión con un proyecto real de Supabase.

## Puesta en marcha

Requiere Node 22.

```bash
npm ci
npm run dev        # http://localhost:3000/guadarrama-sin-barreras/
npm run check      # lint, tipos, formato, pruebas, build y e2e
npm run test:db    # pruebas de la base de datos (requiere PostgreSQL local)
```

## Documentación

| Documento                                                        | Contenido                                          |
| ---------------------------------------------------------------- | -------------------------------------------------- |
| [`CLAUDE.md`](CLAUDE.md)                                         | Instrucciones permanentes del proyecto             |
| [`docs/arquitectura.md`](docs/arquitectura.md)                   | Arquitectura implementada y prevista               |
| [`docs/modelo-de-datos.md`](docs/modelo-de-datos.md)             | Tablas, códigos y ciclo de vida (F1)               |
| [`docs/permisos.md`](docs/permisos.md)                           | Matriz de permisos (F1)                            |
| [`docs/seguridad.md`](docs/seguridad.md)                         | Procedimientos de seguridad y riesgos residuales   |
| [`docs/requisitos.md`](docs/requisitos.md)                       | Requisitos aprobados por la dirección técnica      |
| [`docs/sistema-de-diseno.md`](docs/sistema-de-diseno.md)         | Colores, componentes y reglas de accesibilidad     |
| [`docs/pruebas.md`](docs/pruebas.md)                             | Estrategia de pruebas                              |
| [`docs/despliegue.md`](docs/despliegue.md)                       | GitHub Pages y migración a dominio propio          |
| [`docs/desarrollo-en-la-nube.md`](docs/desarrollo-en-la-nube.md) | Cómo continuar desde Claude Code en la nube        |
| [`docs/hoja-de-ruta.md`](docs/hoja-de-ruta.md)                   | Fases y estado                                     |
| [`docs/pendientes.md`](docs/pendientes.md)                       | Pendientes registrados (pruebas, marca, auditoría) |
| [`docs/decisiones/`](docs/decisiones/)                           | Registro de decisiones técnicas (ADR)              |
