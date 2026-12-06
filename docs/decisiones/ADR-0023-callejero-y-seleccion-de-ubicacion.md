# ADR-0023 · Callejero estático oficial y selección táctil de la ubicación (GSB-182)

- **Estado:** propuesta (GSB-182). Pendiente de revisión; **no fusionada ni desplegada**.
- **Fecha:** 2026-12-06.
- **Complementa** [ADR-0015](ADR-0015-mapa-publico.md) (mapa) y [ADR-0007](ADR-0007-privacidad-por-defecto.md) (privacidad por defecto).

## Contexto

- En la prueba desde Android (GSB-182), el formulario mostró «Indica dónde está la barrera: usa tu
  ubicación o el centro del mapa» aunque la persona había movido el mapa hasta la barrera.
- **Causa (reproducida en un Pixel 7 emulado):**
  - tocar o mover el mapa **no guardaba nada**;
  - solo se guardaba la ubicación con «Usar el centro del mapa» o con el GPS;
  - el botón del centro quedaba **debajo** del mapa, fuera de la pantalla del móvil;
  - la cruz central daba a entender que el punto ya estaba elegido.
- **Fallo adicional:** la respuesta del GPS, que llega con retraso, se aplicaba sobre una copia
  antigua del formulario, así que podía **borrar lo escrito** mientras se esperaba la ubicación.
- **Carrera de carga (encontrada en las pruebas de GSB-182):**
  - si se elegía una dirección, o respondía el GPS, antes de que el mapa diferido terminara de
    cargarse, el mapa aparecía en el centro inicial y no en el punto elegido;
  - corregido: el mapa nace centrado en la ubicación ya elegida.
- **Petición:** buscar por calle y número, limitado al término municipal, sin exigir nunca el GPS.
- **Restricciones de privacidad:**
  - La página de Privacidad enumera de forma cerrada los terceros: Supabase, GitHub Pages y las
    teselas de OpenStreetMap.
  - Un geocodificador consultado **en directo** desde el navegador añadiría otro tercero (texto
    escrito e IP), y los textos legales no se pueden modificar en GSB-182.
  - Además, el servicio público de Nominatim **prohíbe** el autocompletado.

## Decisión

1. **Callejero estático alojado en la propia web** (`public/datos/callejero.json`, ~121 KB):
   - se descarga de nuestro dominio la primera vez que se usa el buscador;
   - la búsqueda se hace **entera en el navegador**: lo escrito no sale del dispositivo;
   - no hay terceros nuevos, ni cambios en Privacidad, ni dependencias de servicios externos en
     producción.
2. **Fuente: CartoCiudad** (Instituto Geográfico Nacional / CNIG), municipio INE 28068, licencia
   **CC BY 4.0**. La atribución se muestra junto al buscador.
   - El generador está en `scripts/callejero/` y es reproducible. Primero descarga
     (`descargar-cartociudad.mjs`) y después construye (`construir.mjs`).
   - Etapas de la descarga:
     - **vías:** `find?type=callejero` recorriendo los identificadores 28068 0000001–0001500;
     - **portales:** búsqueda inversa cada 20 m a lo largo de cada vía oficial;
     - **huecos:** consulta exacta de los números intermedios, que solo se acepta si CartoCiudad
       devuelve ese número en esa vía y en ese municipio.
   - El generador **no inventa ni mueve** ningún dato; solo da formato al nombre («CACERA (LA)» →
     «Calle de la Cacera»).
   - Se **descartan** los portales a más de 150 m de la geometría oficial de su vía (incoherencias
     de la propia fuente). Si hay dos registros del mismo portal, se conserva el más cercano a la
     vía.
   - Se descartaron OpenStreetMap (Overpass y Geofabrik) y el Catastro (INSPIRE) porque no eran
     accesibles desde el entorno de desarrollo.
3. **Tres alternativas independientes** para la ubicación; ninguna es obligatoria por sí sola:
   - **buscar la dirección:** el mapa se centra en el portal o en el punto central de la calle y
     coloca el marcador;
   - **elegir en el mapa:** tocar o pulsar el punto exacto, o mover el mapa y pulsar «Usar el
     centro del mapa»;
   - **GPS:** solo si la persona lo pide y da permiso.
4. **Marcador visible y ajustable.**
   - Se puede arrastrar para afinar, pero arrastrar nunca es necesario (WCAG 2.5.7): tocar otro
     punto o usar el centro sirven igual, y el mapa se maneja con el teclado.
   - Un recuadro muestra las coordenadas elegidas y el **portal oficial más cercano** (a 80 m o
     menos), para que la persona compruebe el lugar antes de enviar.
5. **La referencia textual es independiente:**
   - las coordenadas son el único dato de ubicación;
   - el buscador no rellena la referencia del lugar.
6. **Sin cambios en el servidor:** Supabase, RLS, roles, funciones, migraciones y moderación quedan
   igual. El envío sigue mandando `lat` y `lng`, y el servidor las valida y redondea a 6 decimales.

## Consecuencias

- **Limitación por geometría:**
  - el término municipal se acota con el rectángulo de `LIMITES_MUNICIPIO` (el mismo que valida la
    web y la base de datos);
  - todas las vías y portales del archivo son del municipio 28068 y están dentro de ese rectángulo
    (prueba unitaria);
  - el **polígono** exacto del término no está disponible en las fuentes accesibles.
- **Cobertura** (la de CartoCiudad el 06/12/2026):
  - 325 vías, 263 con portales, y 4.103 portales;
  - un contraste con CartoCiudad de 40 portales al azar coincidió a menos de 1 m en los 40;
  - los portales cubren la mayoría de las calles; las vías sin portales en la fuente se ofrecen
    como calle;
  - si se busca un número que no figura, se indica y se sitúa la calle.
- **Actualización:** regenerar el archivo cuando cambie el callejero oficial
  (`docs/callejero.md`).
- **Peso:** el archivo solo se descarga si se usa el buscador o al elegir un punto (para mostrar
  el portal cercano).
