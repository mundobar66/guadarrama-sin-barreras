-- =============================================================================
-- Guadarrama sin barreras · Migración 6 · Plazos de conservación aprobados por VXG
--
-- GSB-023 (3/12/2026): Vecinos por Guadarrama (VXG) confirma oficialmente
--   · datos de contacto: 90 días después del cierre de la incidencia
--   · fotografías rechazadas: 30 días
-- Con aprobado_por_vxg = true, gsb.purgar_datos_caducados() pasa a aplicarlos.
-- =============================================================================
update gsb.configuracion
set valor = '90',
    aprobado_por_vxg = true,
    descripcion = 'Días que se conservan los datos de contacto tras cerrar la incidencia. Aprobado por VXG (GSB-023).',
    actualizado_en = now()
where clave = 'conservacion_contactos_dias';

update gsb.configuracion
set valor = '30',
    aprobado_por_vxg = true,
    descripcion = 'Días que se conservan las fotografías rechazadas antes de eliminarlas. Aprobado por VXG (GSB-023).',
    actualizado_en = now()
where clave = 'conservacion_fotos_rechazadas_dias';
