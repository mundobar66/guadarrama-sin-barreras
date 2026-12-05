# Procedimientos de seguridad (fase F1)

Este documento recoge cómo debe operarse la capa de datos. **Aún no existe el proyecto real de
Supabase:** todo lo que se describe aquí está verificado solo con PostgreSQL local y en CI, usando un
entorno que reproduce Supabase (`supabase/pruebas/entorno-supabase.sql`).

## 1. Principios

1. **RLS en todas las tablas.** Además, `anon` y `authenticated` **no tienen privilegios de escritura**
   sobre ninguna tabla, así que un error en una política no basta para permitir escrituras.
2. **Solo se escribe a través de funciones** `SECURITY DEFINER` con `search_path` vacío. Cada función
   valida permisos y escribe el historial y la auditoría en la misma transacción.
3. **El esquema `gsb` nunca se expone.** La web solo ve las funciones del esquema `api`.
4. **El rol se comprueba en cada llamada contra `gsb.miembros_equipo`.** Los claims del JWT que
   alguien pueda manipular (`app_metadata`, `user_metadata`, etc.) **no** conceden permisos.
5. **Las operaciones del equipo exigen MFA** (`aal2`).
6. **Los datos de contacto** solo se consultan con `api.ver_contacto`. Cada consulta queda auditada
   y está limitada a 30 por hora y persona.

## 2. Puesta en marcha en Supabase (acción humana; F1 no la autoriza)

Cuando se autorice crear el proyecto:

1. Crear el proyecto en el plan gratuito, en una región de la UE (ADR-0008).
2. Aplicar las migraciones en orden con `supabase db push` (CLI) o desde el editor SQL.
   **No aplicar** `supabase/pruebas/entorno-supabase.sql`: solo sirve para las pruebas.
3. _Settings → API → Exposed schemas_: añadir `api` y **quitar `public`** si no se usa.
   **No añadir `gsb`.**
4. _Authentication → Multi-Factor_: activar TOTP.
5. Desactivar el registro abierto de usuarios si no se necesita (el equipo se invita).
6. Dar de alta al primer administrador con el editor SQL (es la única operación manual sobre
   `gsb.miembros_equipo`):
   `insert into gsb.miembros_equipo (usuario_id, rol) values ('<uuid>', 'administrador');`
7. Guardar la clave `service_role` **solo** en los secretos de las Edge Functions. Nunca en el
   repositorio, en el navegador ni en GitHub Actions si no es imprescindible.

## 3. Altas, bajas y revocación

- **Alta:** un administrador con MFA llama a `api.asignar_rol(usuario, rol)`.
- **Baja:** se llama a `api.revocar_rol(usuario)`. **Surte efecto inmediato**, aunque la persona
  conserve un JWT válido, porque el rol se comprueba en cada llamada.
- Nadie puede cambiar ni revocar su propio rol. Debe haber **al menos dos administradores** para no
  quedarse sin acceso.
- Si una cuenta del equipo queda comprometida:
  1. revocar el rol;
  2. cerrar sus sesiones en _Authentication → Users_;
  3. revisar en `gsb.auditoria` todas sus acciones (`usuario_id`);
  4. comprobar la integridad del historial con `api.verificar_historial`.

- **Activación y recuperación (GSB-065, ADR-0019):** la contraseña la elige solo la persona
  titular en `/gestion/activar/`, con un enlace de un solo uso que no se consume hasta pulsar
  «Continuar». La sesión del enlace vive en memoria y se cierra al guardar. Con TOTP activo, el
  código se exige antes de cambiar la contraseña. Nunca se fija una contraseña con `service_role`
  ni se borran o recrean usuarios.

## 4. Secretos y datos personales

- El repositorio no contiene credenciales. Las pruebas usan la contraseña local `postgres` en
  contenedores desechables.
- Los datos sintéticos de prueba están marcados como **PRUEBA**, usan el dominio reservado
  `ejemplo.invalid` y **solo existen en las bases de datos de prueba**, que se crean y se destruyen
  en cada ejecución. Las migraciones no contienen incidencias de ejemplo.
- `scripts/db/preparar-bd.mjs` se niega a funcionar contra hosts que no sean locales.

## 5. Conservación y purgado

- Los plazos están en `gsb.configuracion` y son **provisionales** hasta que VXG los apruebe.
- Un administrador los ajusta con `api.actualizar_configuracion(clave, valor, aprobado_por_vxg)`.
  El cambio queda auditado con el valor anterior y el nuevo.
- `gsb.purgar_datos_caducados()` se ejecutará periódicamente desde el servidor (F3/F4, con
  `pg_cron` o una Edge Function programada). No borra contactos ni fotos mientras el plazo
  correspondiente no esté aprobado.

## 6. Límites contra la enumeración y las consultas masivas

| Mecanismo                                    | Valor inicial   | Configurable |
| -------------------------------------------- | --------------- | ------------ |
| Entropía del código privado                  | 128 bits        | No           |
| Fallos de seguimiento por cliente            | 10 cada 15 min  | Sí           |
| Fallos de seguimiento globales               | 600 por minuto  | Sí           |
| Consultas de contacto por persona del equipo | 30 por hora     | Sí           |
| Resultados por página en la API pública      | 200 como máximo | No           |
| Fotos por incidencia y tipo                  | 6               | Sí           |

## 7. Riesgos residuales conocidos

1. **La cabecera `X-Forwarded-For` puede falsearse.** El límite por cliente es orientativo. La
   protección real son los 128 bits de entropía y el límite global. En la F3 se añadirá Turnstile.
2. **El límite global es un compromiso.** Un atacante puede agotarlo y bloquear temporalmente las
   consultas de seguimiento de todo el mundo (sin exponer datos). Por eso es configurable.
3. **Los límites del municipio son provisionales** (un rectángulo). Hay que sustituirlos por el
   polígono oficial (RF-02).
4. **El propietario de los objetos en Supabase es el rol `postgres`.** Quien tenga acceso al panel
   de Supabase puede saltarse todas las protecciones. Hay que limitar esas cuentas y protegerlas con MFA.
5. **Las pruebas se ejecutan con una simulación de Supabase**, no con Supabase real. Antes de
   publicar habrá que repetir una batería mínima contra el proyecto real (sin datos reales).
6. **Retirada de publicaciones (GSB-073, ADR-0020).** Solo la administración con aal2, con motivo
   y código escrito, por `api.retirar_publicacion`; queda en el historial y en la auditoría. El
   equipo solo puede borrar de `fotos-publicas` archivos de fotos rechazadas
   (`gsb.foto_publica_retirable`). El borrado real está verificado en local con el servidor real de
   Supabase Storage (GSB-078) y en producción con la prueba controlada P-36 (GSB-2026-000004,
   GSB-103). La migración está aplicada en producción (SQL 07 v3, GSB-094).

## 8. Respuesta ante incidentes

1. Contener: revocar las cuentas afectadas y, si hace falta, rotar las claves de Supabase. Si
   se ha publicado algo por error, retirarlo desde el panel (guía de moderación §5).
2. Evaluar: auditoría, historial (`api.verificar_historial`) y registros de Supabase.
3. Notificar: si hay datos personales afectados, VXG decide sobre la notificación a la autoridad
   (RGPD, 72 h). **Pendiente:** designar a la persona responsable (depende de VXG).
4. Registrar la incidencia y las medidas en un informe GSB.
