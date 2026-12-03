# ADR-0006 · Logotipo oficial, favicon simplificado y paleta derivada

- **Estado:** Aceptada (GSB-002); **revisada en GSB-010** · **Fecha:** 03/12/2026

## Historia

En F0 se usó `LogoReservado`, un recuadro vacío, a la espera del archivo oficial.

## Decisión (GSB-010)

- **Logotipo oficial.** VXG confirma que el archivo recibido (`212780.jpg`) es su logotipo y
  autoriza su uso. Se guarda **sin modificar** en `public/marca/logo-vxg-original.jpg` (mismo
  SHA-256 que el original). Además hay dos copias reducidas **solo de tamaño** (160 y 320 px),
  con el mismo diseño, para que la cabecera cargue rápido.
- **Dónde se usa:**
  - en la cabecera, con el texto alternativo «Vecinos por Guadarrama»;
  - en el pie, con «Logotipo de Vecinos por Guadarrama».

  Como el JPG tiene fondo blanco, en el pie (oscuro) va sobre una placa blanca. No se recorta, no se recolorea y no se vectoriza.

- **Favicon simplificado** (autorizado): círculo azul y marca de verificación verde, sin árbol ni
  texto (ilegibles a 16–32 px). Archivos: `src/app/icon.svg` (fuente), `favicon.ico`
  (16/32/48 px) y `apple-icon.png` (180 px), generados a partir del SVG.
- **Paleta:** ver ADR-0016.

## Pendiente

- Versión vectorial (SVG), PNG transparente y variante horizontal del logotipo, si VXG las tiene (P-18).
- Validación del favicon por VXG.
