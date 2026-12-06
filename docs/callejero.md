# Callejero de Guadarrama (GSB-182)

El buscador de direcciones del formulario «Comunicar» usa un **callejero estático** publicado en la
propia web: `public/datos/callejero.json`. La decisión y sus motivos están en
[ADR-0023](decisiones/ADR-0023-callejero-y-seleccion-de-ubicacion.md).

## Fuente y licencia

- **CartoCiudad**, del Instituto Geográfico Nacional / CNIG. Municipio INE **28068** (Guadarrama).
- Licencia **CC BY 4.0**. Atribución obligatoria: «© Instituto Geográfico Nacional (CartoCiudad)».
  Se muestra junto al buscador y va dentro del propio archivo (`fuente`, `atribucion`, `licencia`).
- La web **no consulta CartoCiudad**: lo que escribe el vecino no sale de su navegador. No hay que
  cambiar el texto de Privacidad.

## Contenido actual (06/12/2026)

- **Volumen:** 325 vías, 263 con portales, y 4.103 portales (~121 KB).

  | Núcleo                | Vías | Portales |
  | --------------------- | ---- | -------- |
  | Guadarrama            | 199  | 2.253    |
  | Las Cabezuelas        | 83   | 1.251    |
  | Vallefresnos-El Peñón | 20   | 366      |
  | Los Negrales          | 8    | 100      |
  | La Serranilla         | 6    | 68       |
  | Tablada               | 6    | 45       |
  | Alderete              | 1    | 20       |
  | Canto de la Pata      | 2    | 0        |

- **Descartados:**
  - 5 portales a más de 150 m de su vía (Cerro Minguete 6 y 7, Alameda Segunda 29, Chopera 2 y
    Camino de Pradovera 21);
  - 7 registros repetidos del mismo portal.
- **Contraste:** 40 portales elegidos al azar, consultados uno a uno en CartoCiudad; los 40
  coinciden a menos de 1 m.

## Formato

```jsonc
{
  "version": 1,
  "fuente": "CartoCiudad (…) Municipio 28068 (Guadarrama).",
  "atribucion": "© Instituto Geográfico Nacional (CartoCiudad)",
  "licencia": "CC BY 4.0",
  "generado": "AAAA-MM-DD",
  // [nombre visible, población, lat, lng del punto central de la vía, portales]
  // portal: [número, lat, lng, letra opcional]
  "vias": [["Calle Alfonso Senra", "Guadarrama", 40.67, -4.08, [[2, 40.67, -4.08]]]],
}
```

## Regenerarlo

Hace falta un equipo con acceso a `www.cartociudad.es`. Las consultas se hacen de tres en tres,
para no saturar el servicio público.

```bash
# 1) Descarga en bruto (vías → portales por muestreo → huecos). Tarda cerca de una hora.
NODE_USE_ENV_PROXY=1 node scripts/callejero/descargar-cartociudad.mjs /tmp/callejero
# 2) Construcción del archivo publicado (muestra lo descartado y por qué).
node scripts/callejero/construir.mjs /tmp/callejero public/datos/callejero.json
# 3) Comprobaciones: integridad del archivo y búsqueda.
npx vitest run tests/unit/callejero.test.ts
```

`NODE_USE_ENV_PROXY=1` solo hace falta detrás de un proxy, como en el entorno en la nube.

## Reglas de calidad (no se inventa nada)

- **Vías.**
  - Solo se incluyen las que CartoCiudad devuelve con `muniCode = 28068` y con geometría.
  - El nombre solo cambia de formato: «CACERA (LA)» → «Calle de la Cacera».
- **Portales.**
  - Solo se aceptan respuestas de tipo `portal` del municipio, con número y en una vía conocida.
  - Si hay vías con el mismo nombre, cada portal va a la **más cercana**.
  - Se descarta un portal si está a más de **150 m** de la geometría oficial de su vía: son
    incoherencias de la fuente, como registros con el nombre de una vía situada a 2 km.
  - Si hay dos registros del mismo número y letra, se conserva el **más cercano** a la vía.
- **Límites.**
  - Todas las coordenadas deben estar dentro del rectángulo municipal (`LIMITES_MUNICIPIO`), que
    es el mismo con el que validan la web y la base de datos.
  - Lo comprueba `tests/unit/callejero.test.ts`.

## Limitaciones conocidas

- **Cobertura de portales.** Es la de CartoCiudad en la fecha de generación. El muestreo cada
  20 m y la consulta de huecos pueden no encontrar portales con un número mayor que el más alto
  hallado en una calle.
- **Número que no figura.** El buscador lo indica, sitúa la calle y pide tocar el punto exacto en
  el mapa.
- **Límite del término.** Se usa un rectángulo, no el polígono exacto del término municipal.
- **Fuentes descartadas.** Overpass y Geofabrik (OpenStreetMap) y el Catastro (INSPIRE) no eran
  accesibles desde el entorno de desarrollo. Pueden servir para contrastar la cobertura en el
  futuro.
