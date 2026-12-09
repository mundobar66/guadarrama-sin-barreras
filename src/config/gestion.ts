/**
 * Configuración del panel de gestión.
 *
 * Sección «Equipo» (P-31): asigna y revoca roles con `api.asignar_rol` y `api.revocar_rol`.
 * Solo se muestra cuando la migración 20261209100000 (P-40) está APLICADA en producción
 * (SQL manual 17, `docs/procedimiento-sql-17.md`); sin ella, dos administraciones que se revocan a
 * la vez podrían dejar el proyecto sin ninguna.
 *
 * Se activa con la variable del repositorio `GSB_EQUIPO = activado` (deploy.yml la pasa como
 * `NEXT_PUBLIC_GSB_EQUIPO`). Sin la variable, la sección no existe en la web publicada. La
 * exportación de pruebas la activa para poder probarla con la API simulada.
 */
export const equipoActivado = process.env.NEXT_PUBLIC_GSB_EQUIPO === 'activado';
