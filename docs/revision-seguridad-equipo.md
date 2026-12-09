# Revisión de seguridad de la sección «Equipo» (P-31, PR #14, GSB-098)

Alcance: `src/components/gestion/EquipoAdministracion.tsx`, `src/lib/gestion/equipo.ts`, su uso en
`PanelGestion.tsx` y las funciones que llama, `api.asignar_rol` y `api.revocar_rol`
(`supabase/migrations/20261203100300_api.sql`). Estas funciones ya están en producción. La PR
**no añade SQL**: la interfaz no concede ningún permiso que la base de datos no conceda ya.

| #   | Requisito (GSB-098)                          | Dónde se garantiza                                                                                                                                                                                           | Prueba                                                                                                       | Resultado                   |
| --- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | --------------------------- |
| 1   | Administración solo con MFA                  | `gsb.exigir_administrador()`: rol activo `administrador` **y** `aal = 'aal2'` en el JWT. `execute` solo para `authenticated` (anónimos, 42501).                                                              | `tests/db/acceso.test.ts` «usuarios del equipo sin MFA (aal1)»; «escalada de privilegios» en `roles.test.ts` | Cumple                      |
| 2   | Imposible cambiar el propio rol              | `p_usuario = auth.uid()` → «No puedes modificar tu propio rol» / «No puedes revocar tu propio acceso»                                                                                                        | `roles.test.ts` «un administrador no puede cambiar ni revocar su propio rol»                                 | Cumple                      |
| 3   | No perder la última cuenta de administración | Consecuencia del punto 2: quien actúa es administrador con aal2 y no puede quitarse el rol, así que tras cada llamada sigue habiendo al menos uno                                                            | Punto 2, y «un administrador revocado pierde también los permisos»                                           | Cumple, con riesgo residual |
| 4   | Sin exposición de datos personales           | La sección solo maneja el UID, que no es secreto. No lista cuentas, correos ni nombres. El aviso muestra solo los 8 primeros caracteres. Los errores se traducen a mensajes genéricos (`mensajeErrorEquipo`) | `tests/unit/equipo.test.ts`                                                                                  | Cumple                      |
| 5   | Confirmación explícita                       | Botones desactivados salvo UID válido, casilla «He comprobado en Supabase…» marcada y los 8 primeros caracteres escritos. El campo se limpia tras cada operación                                             | 3 e2e en `gestion.spec.ts` (escritorio y móvil)                                                              | Cumple                      |
| 6   | Auditoría de asignaciones y revocaciones     | `gsb.auditar('asignar_rol' / 'revocar_rol')` dentro de la misma transacción, a nombre de `auth.uid()`. `gsb.auditoria` no admite `update`, `delete` ni `truncate` (disparadores)                             | `roles.test.ts` (acciones `asignar_rol`, `revocar_rol` en la auditoría)                                      | Cumple                      |

Otros puntos comprobados:

- Un moderador no puede asignarse ni asignar roles. Nadie puede escribir directamente en
  `gsb.miembros_equipo`.
- La sección solo se muestra a administración (`esAdmin`), pero eso es comodidad, no seguridad: la
  barrera real es la base de datos.
- La revocación surte efecto en la siguiente llamada, porque el rol se lee en cada operación y no
  del JWT.

## Riesgo residual (P-40)

Si **dos** cuentas de administración se revocan **la una a la otra a la vez**, en dos transacciones
concurrentes, cada una comprueba su propio rol antes de que se confirme la otra revocación. Las dos
podrían terminar, y quedaría sin administración.

- **Probabilidad:** muy baja. Hoy hay una sola cuenta de administración, así que no puede ocurrir.
- **Recuperación:** la persona titular del proyecto de Supabase restablece el rol desde el editor
  SQL del panel.
- **Corrección preparada (GSB-199):** migración `20261209100000_serializar_roles.sql`, con pruebas de concurrencia
  reales (`tests/db/roles-concurrencia.test.ts`) y SQL manual 17/18/19 (`docs/procedimiento-sql-17.md`). **Sin
  aplicar en producción.** Hay que aplicarla antes de dar de alta la segunda cuenta de administración (P-31).
- **Propuesta original (GSB-098):** una migración nueva que serialice `asignar_rol` y
  `revocar_rol` con un bloqueo y vuelva a comprobar, ya dentro del bloqueo, que quedará al menos
  una cuenta de administración activa. Necesita su propio SQL manual y autorización. No bloquea la
  PR #14.
