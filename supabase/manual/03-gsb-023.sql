-- ⚠ SUSTITUIDO por 05-intervencion-unica.sql (GSB-030). No ejecutar este archivo.
-- =============================================================================
-- GSB-023 · Ejecutar UNA vez en el SQL Editor del proyecto guadarrama-sin-barreras.
-- 1) Plazos de conservación aprobados por VXG (migración 20261203120000).
-- 2) Rol «administrador» para secretariageneralvxg@gmail.com. Requiere que la cuenta
--    ya exista: Authentication → Users → Add user → «Send invitation» (la persona
--    titular elige su propia contraseña; la verificación TOTP se exige al entrar en /gestion/).
-- =============================================================================
begin;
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

insert into gsb.miembros_equipo (usuario_id, rol)
select id, 'administrador' from auth.users
where email = 'secretariageneralvxg@gmail.com'
on conflict (usuario_id) do update set rol = excluded.rol, activo = true;
commit;

-- Comprobaciones: 90/true, 30/true y una fila «administrador».
select clave, valor, aprobado_por_vxg from gsb.configuracion
where clave like 'conservacion_%' order by clave;
select u.email, m.rol, m.activo
from gsb.miembros_equipo m join auth.users u on u.id = m.usuario_id;
