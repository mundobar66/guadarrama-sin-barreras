# Activaciones pendientes · coordinación desde Android (GSB-215)

**10/12/2026. Proyecto exclusivo `gfijpxokvfbekuqxyjgm`; organización VXG
`dkuvjwjwdwiwfxvxmbgt`.** Plan de ejecución preparado, sin credenciales, altas, cambios de
configuración ni activaciones. La recepción debe permanecer abierta. No requiere conectar el
ordenador del titular para preparar documentos o tomar decisiones.

## 1. Lo que ya está acreditado y no se repite

| Comprobación     | Evidencia previa                                                             |
| ---------------- | ---------------------------------------------------------------------------- |
| P-40             | GSB-212: SQL 17 aplicado, seis filas correctas; SQL 18 `APLICADA`            |
| Equipo           | Una administración con TOTP, ninguna moderación                              |
| SMTP             | Propio configurado (GSB-219); puerto 465 desde Supabase verificado (GSB-225) |
| Limpieza técnica | `gsb-purga-diaria`, activa a las 03:17 UTC; últimas cinco correctas          |
| Nuevas purgas    | Contactos/fotos/incidencias/auditoría sin aprobar en BD                      |
| Copias           | Sin activar; `gsb_copias` NOLOGIN; sin clave pública configurada             |

Estas evidencias del 09/12/2026 sirven para preparar; antes de un cambio autorizado se confirma
solo el estado que pueda afectarlo. No repetir despliegues o SQL de resultado incierto: primero
consultar estado. SQL 10/13 no se repiten; SQL 12/15 no se ejecutan; SQL 11/14 antiguos no se usan
sin resolver las comprobaciones de identidad.

## 2. Intervención agrupada de VXG

Se puede recabar en una sola respuesta **sin secretos**:

1. Confirmación del buzón institucional existente como remitente de Auth, aceptación del alcance
   de su contraseña de aplicación y autorización del ajuste SMTP concreto cuando se acredite su
   disponibilidad. No se crea proveedor ni se aceptan nuevas condiciones.
2. Persona, correo y rol elegidos para la segunda cuenta, confirmación de compromiso firmado y
   constancia de incorporación al RAT. La información identificativa se entrega por canal
   privado; el repositorio solo registra que se cumplió. Para resolver la continuidad de P-31,
   VXG debe elegir una segunda administración, no únicamente moderación.
3. Decisiones de custodia de la clave privada de copias, frase y recuperación de TOTP, y de
   retención dentro de las cuotas gratuitas. No enviar claves, frases, QR ni códigos al chat.

**La activación de purgas se solicita después**, con el SQL concreto y revisado, recuentos
actualizados, recuperación comprobada y riesgos resueltos o aceptados expresamente. No mezclar
esta autorización destructiva con la elección de SMTP o del equipo.

## 3. Sesiones privadas mínimas

| Persona / sesión       | Acción privada imprescindible                                                                                                               | Condición de parada                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Titular, Android       | Si se autoriza: generar/custodiar una contraseña de aplicación disponible y escribirla directamente en el campo secreto de SMTP de Supabase | No disponible sin reducir MFA, no existe control privado o no hay custodia segura                 |
| Nueva persona, Android | Tras la invitación autorizada: contraseña propia, TOTP y custodia independiente; después comprobar acceso con su rol                        | No consta firma, no llega correo, no se puede custodiar TOTP o el acceso da un resultado incierto |
| Custodios de copias    | Generar y custodiar clave privada y frase fuera de GitHub/Supabase y acreditar restauración en entorno aislado                              | No hay entorno de confianza con recuperación comprobada                                           |

El navegador en la nube puede continuar aunque el ordenador esté apagado. El titular toma el
control únicamente para autenticarse o introducir secretos. Si no puede garantizarse entrada
privada, se difiere ese paso; no se le pide la credencial por chat. Las operaciones que requieran
el gestor o entorno seguro disponible solo en el ordenador se reservan para cuando pueda usarlo.

## 4. Condiciones para continuar y documentación de referencia

- SMTP y segunda administración: [procedimiento](autenticacion-pendientes.md) §5. No restablecer
  la contraseña de la única administración para probar el correo; usar la invitación real
  autorizada. Mantener el acceso y TOTP existentes.
- Copias y restauración: [procedimiento](copias-de-seguridad.md). La inspección estructural o una
  huella correcta no acreditan el descifrado ni la restauración. No activar automatización antes
  de cumplir sus requisitos, cuotas y autorización.
- Purgas: [procedimiento](conservacion-y-purgas.md) §§3–6. Falta `pg_net`, traspaso privado del
  secreto, recuperación verificada y decisión sobre la carrera de fotos/reapertura. No instalar,
  desplegar, aprobar plazos ni programar tareas con la autorización de preparación.

El cierre de cada operación debe aportar referencia de autorización, fecha, resultado observado,
recuentos y enlace de ejecución si existe. Un bloqueo debe identificar la garantía concreta que
falta; una propuesta escrita no se registra como cambio de producción completado.
