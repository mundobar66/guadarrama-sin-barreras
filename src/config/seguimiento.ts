/**
 * Recuperación de incidencias por correo (ADR-0025). DESACTIVADA por defecto: solo se muestra y se
 * anuncia con el valor exacto `NEXT_PUBLIC_GSB_RECUPERACION=activada` en la construcción. En
 * producción sale de la variable del repositorio `GSB_RECUPERACION` (ver `.github/workflows/deploy.yml`).
 * El servidor tiene su propio interruptor (secreto `GSB_RECUPERACION` de la función), de modo que
 * activar uno sin el otro no expone nada.
 */
export const recuperacionActivada = process.env.NEXT_PUBLIC_GSB_RECUPERACION === 'activada';
