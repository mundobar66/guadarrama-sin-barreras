-- =============================================================================
-- PLAN B · Asignar el rol de administración a la primera persona moderadora.
-- Antes: crear la cuenta en Authentication → Users → Add user → Create new user
-- (con «Auto Confirm User»). Sustituir el correo y ejecutar en el SQL Editor.
-- =============================================================================
insert into gsb.miembros_equipo (usuario_id, rol)
select id, 'administrador' from auth.users
where email = lower('CORREO-DE-LA-PERSONA@ejemplo.com')
on conflict (usuario_id) do update set rol = excluded.rol, activo = true;

-- Comprobación: debe devolver una fila.
select u.email, m.rol, m.activo
from gsb.miembros_equipo m join auth.users u on u.id = m.usuario_id;
