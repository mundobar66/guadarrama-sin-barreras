# Restauración operativa de copias cifradas (GSB-215)

## Alcance y estado

Este procedimiento prepara la primera prueba y las revisiones trimestrales de P-41. No activa
copias, no autoriza restauraciones en Supabase ni cambia la recepción de incidencias.

La copia contiene las tablas de `gsb` y las fotografías de `fotos-cuarentena` y `fotos-publicas`.
El esquema se reconstruye con las migraciones del repositorio. No es una copia completa del
proyecto Supabase ni sustituye un plan de recuperación de las cuentas y la configuración.

**Con el titular solo en Android y su ordenador apagado:** se pueden preparar código,
documentación, cuotas y verificaciones públicas. La generación/custodia independiente de la
clave privada y la restauración real quedan pendientes de un equipo de confianza. No se
importará la clave de VXG al navegador en la nube, a GitHub ni a esta sesión para eludir ese
requisito. Un ensayo con claves desechables no acredita la custodia ni la recuperación de VXG.

## Qué acredita cada comprobación

| Nivel | Comprobación                                                                        | Alcance del resultado                                                                                                         |
| ----- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1     | SHA-256 del archivo y de cada parte; estructura completa frente al manifiesto       | Detecta discrepancias con los resúmenes proporcionados. Los resúmenes sin firma no prueban por sí solos quién creó el archivo |
| 2     | Forma OpenPGP, RSA de 4096 bits, destinatario esperado y SEIPD v1                   | Rechaza estructuras inválidas; no acredita que los bytes se puedan descifrar                                                  |
| 3     | Descifrado con la clave recuperada y señales `ENC_TO`, `DECRYPTION_OKAY`, `GOODMDC` | Acredita descifrado e integridad criptográfica de cada parte y foto                                                           |
| 4     | Carga en PostgreSQL desechable y recuperación de todas las fotos                    | Compara los recuentos por tabla con el manifiesto y la correspondencia de todas las fotos con los datos                       |

`verificar` realiza niveles 1 y 2 sin clave privada. `restaurar` realiza los cuatro. Un flujo
verde que omite crear/verificar/guardar no demuestra que exista una copia. La primera copia
no se da por recuperable hasta completar niveles 3 y 4 con la clave de VXG recuperada de su
custodia independiente. Después se propone repetir la prueba cada trimestre y tras cambiar
claves, esquema o formato.

El comando operativo compara **recuentos**, no la igualdad del contenido con una base original
desaparecida. La prueba automatizada con datos ficticios sí compara el contenido completo por
tabla y los bytes de las fotos. Ninguno de estos ensayos prueba por sí solo el inicio de sesión,
el funcionamiento de Supabase Auth o la recepción web después de un desastre real.

## Condiciones para comenzar la prueba real

1. Existe un artefacto de copia completa, con su `.tar` y su `.sha256`, obtenido de una ejecución
   identificada de GitHub Actions. Se conserva el enlace de ejecución y el commit exacto del flujo.
2. Está disponible el identificador público de 16 caracteres hexadecimales de la subclave RSA
   de cifrado esperada, contrastado fuera del propio artefacto. No se acepta únicamente el ID
   escrito por un manifiesto que se está comprobando.
3. VXG acredita dos ejemplares recuperables de la clave privada en custodias independientes,
   con la frase de paso en custodia separada y certificado de revocación conservado. La prueba
   no se hace con la única copia de la clave.
4. Se dispone de un ordenador de confianza, disco cifrado y espacio suficiente para el archivo,
   las partes descifradas temporales, la base local y las fotos. Los datos en claro no se
   guardarán en una carpeta sincronizada, compartida ni en el repositorio.
5. Se usa Node.js 22, GnuPG, `tar`, dependencias del repositorio y un PostgreSQL local
   desechable con `pgcrypto`. La conexión local dispone de permisos para crear una base,
   roles y extensiones y usar `session_replication_role`; no es `gsb_copias`.
6. La intervención sobre una copia real está autorizada por VXG. Recuperar en un proyecto de
   Supabase o cambiar cuentas/roles necesita su propio alcance y autorización.

La falta de cualquiera de estas condiciones impide declarar superada la prueba real. No se
piden claves privadas, frases ni contraseñas por chat.

## Preparación del equipo (antes de importar secretos)

Los ejemplos son para Bash en un equipo local de confianza. No están validados como comandos
de Windows PowerShell. La utilidad `scripts/windows/copias-vxg.ps1 verificar` cubre el
descifrado sin PostgreSQL (nivel 3); no sustituye el nivel 4.

1. Preparar una copia de trabajo del **commit del flujo que creó el artefacto** y ejecutar
   `npm ci` antes de importar la clave. Comprobar que contiene el script de restauración con
   las salvaguardas descritas abajo. Si el commit es anterior a ellas, incorporar únicamente
   la versión revisada del procedimiento/script en un entorno local separado, manteniendo las
   migraciones de origen. No ejecutar automáticamente código de un artefacto.
2. Comprobar que la lista `migracionesDelRepositorio` del manifiesto coincide exactamente con
   los archivos locales, en orden. El comando `restaurar` lo exige; un nombre coincidente no
   sustituye la revisión del commit y de su integridad. Una copia antigua exige su esquema de
   origen o un procedimiento de compatibilidad revisado.
3. Para el estado posterior a P-40, la lista debe incluir
   `20261209100000_serializar_roles.sql`, junto con las migraciones anteriores. La preparación
   local aplica ese archivo, que contiene el cambio de SQL 17, **sin ejecutar SQL 17 ni ningún
   SQL manual contra producción**. Los SQL 11/14 y sus comprobaciones de identidad del proyecto
   no se usan como prueba de identidad de una base de restauración local.
4. Descargar `.tar` y `.sha256` a una carpeta exclusiva `copia`, fuera del repositorio, y guardar
   el identificador de ejecución y el SHA-256 en un registro interno independiente. Mantener el
   original cifrado sin modificar, aunque falle un ensayo.
5. Crear una carpeta privada de trabajo, fuera del repositorio. Su padre debe ser real, sin
   enlaces simbólicos, y el destino final `resultado` debe **no existir**. No usar `/`, la
   carpeta personal, una carpeta de custodia, un disco compartido ni la propia carpeta `copia`.
6. Preparar un PostgreSQL dedicado a este ensayo. No usar puertos que sean túneles SSH, VPN,
   redirecciones a Supabase o a bases remotas. Una dirección loopback no puede demostrar por
   sí sola que no haya un túnel: eso debe verificarse al crear el entorno local.

Ejemplo opcional de PostgreSQL desechable con una imagen oficial ya descargada; no requiere
ni crea proyectos Supabase. Se ejecuta solo en el ordenador de la prueba:

```bash
docker run --name gsb-restauracion-prueba --rm \
  -p 127.0.0.1:55432:5432 \
  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17
```

Este contenedor no usa volúmenes y pierde sus datos al detenerse. La autenticación `trust`
es únicamente para este contenedor desechable ligado a loopback, en un ordenador personal de
confianza; nunca para una instalación compartida ni para producción. No eliminar un contenedor
previo con ese nombre sin comprobar antes a quién pertenece y qué contiene. Si ya existe, parar
y resolverlo; no reutilizarlo a ciegas.

## Recuperación de la clave desde una custodia independiente

1. Trabajar con una copia del ejemplar custodiado, sin mover ni sobrescribir el original.
   Registrar solo qué custodia se comprobó y quién lo hizo, sin ruta privada, contenido ni frase.
2. Crear un almacén GnuPG temporal y privado, **distinto del almacén habitual** del equipo.
   Importar desde el soporte custodiado. No usar `--export-secret-keys` para publicar pruebas.
3. Contrastar la huella completa de la clave y la subclave de cifrado con el inventario de VXG.
   El identificador de 16 caracteres se usa para los comandos; la huella completa reduce el riesgo
   de confundir claves con nombres o identificadores parecidos.
4. Obtener la frase por el canal de custodia establecido y escribirla solo en la ventana de
   GnuPG. No usar un argumento `--passphrase`, una variable persistente ni un archivo de texto.
5. Cifrar y descifrar una frase sintética local con esa subclave. La frase debe recuperarse
   exactamente y GnuPG debe confirmar `GOODMDC`. No basta con que la importación de la clave
   termine sin error. Después realizar la restauración de la copia real.
6. Repetir la prueba de acceso desde el segundo ejemplar de custodia, usando otro almacén
   temporal, y dejar constancia interna de ambos resultados. No borrar el primer ejemplar para
   simular esta independencia.

Ejemplo de creación del almacén temporal y de importación (la ruta de la clave se selecciona
localmente; nunca se comunica por chat):

```bash
umask 077
export GNUPGHOME="$(mktemp -d "${TMPDIR:-/tmp}/gsb-vxg-clave.XXXXXX")"
gpg --import /ruta/local/del/ejemplar-custodiado.asc
gpg --list-secret-keys --with-subkey-fingerprint --keyid-format long
```

No se ejecuta esta importación en GitHub ni en el navegador en la nube. El ensayo desechable
de desarrollo emplea otra clave y otro almacén y no reemplaza estas comprobaciones de VXG.

## Verificar y restaurar

En los ejemplos siguientes se sustituyen las rutas locales y el ID público por los comprobados.
`GSB_COPIA_DB_URL` y las claves de funciones no se necesitan para verificar/restaurar un artefacto
descargado: no se conecta a producción ni se descarga una foto desde Supabase.

```bash
export GSB_COPIA_CLAVE_ID='XXXXXXXXXXXXXXXX'
node scripts/copias/copia-seguridad.mjs verificar /ruta/local/copia
```

Debe devolver código 0, «ÍNTEGRA Y COMPLETA» y declarar expresamente que no ha descifrado.
Los niveles 1 y 2 se pueden realizar sin importar la clave privada. No confundir este resultado
con «RECUPERABLE».

Para el contenedor desechable del ejemplo, con su puerto confirmado:

```bash
export DATABASE_URL='postgres://postgres@127.0.0.1:55432/postgres'
node scripts/copias/copia-seguridad.mjs restaurar /ruta/local/copia /ruta/local/trabajo/resultado
```

El script exige una `DATABASE_URL` **explícita**, protocolo PostgreSQL, IP literal `127.0.0.1`
o `[::1]`, base de administración `/postgres`, sin parámetros ni fragmento. Rechaza nombres DNS,
incluidos `localhost` y `postgres`; no permite desviar el host mediante parámetros de la URL.
La base `gsb_restauracion_copia` debe estar ausente. El script comprueba la ausencia antes de
descifrar y la crea sin `DROP`, por lo que también falla si aparece una base del mismo nombre
durante la ejecución. El destino de fotos debe ser nuevo y no contener enlaces en sus padres;
se reserva de forma exclusiva con permisos de propietario. No se acepta una carpeta ya vacía.

Un resultado correcto termina con código 0 y «Copia RECUPERABLE», e informa de:

- descifrado de cada archivo con la subclave esperada y `GOODMDC`;
- filas restauradas iguales al manifiesto, tabla a tabla;
- todas las fotos de ambos buckets descifradas y asociadas a sus rutas esperadas;
- datos en `gsb_restauracion_copia` y fotos bajo `resultado/fotos/`.

Un bucket sin fotos es válido si los datos y el manifiesto coinciden en cero; no demuestra que
se haya ensayado una fotografía de ese bucket. La primera prueba real debe registrar este límite.

## Errores, registros y limpieza

- Ante cualquier error, la copia no se declara recuperable. Registrar únicamente fase, código
  de salida y mensaje limpio; no publicar filas, fotografías, rutas de fotos, direcciones de
  conexión, salidas de `auth`, claves ni frases. Las capturas no deben incluir datos descifrados.
- No repetir una restauración sobre el mismo destino. Si quedaron la base o las fotos tras un
  fallo, se consideran datos en claro: conservarlas solo mientras se diagnostica en el equipo
  autorizado. Revisar su pertenencia al ensayo antes de limpiarlas.
- El script borra su carpeta temporal propia al salir, también ante un error. **No borra** la
  base local creada ni el destino final. No usar `npm run db:preparar` para «arreglar» una
  restauración: esa utilidad de pruebas recrea bases por defecto.
- Al finalizar la revisión, cerrar clientes locales. Si se empleó el contenedor desechable de
  este documento y se ha confirmado su pertenencia al ensayo, detener **solo ese contenedor**:
  `docker stop gsb-restauracion-prueba`. No ejecutar `docker system prune`, `dropdb` sobre una
  conexión heredada ni borrados recursivos sobre rutas copiadas de otra sesión.
- Eliminar mediante el explorador local únicamente `resultado` y el almacén temporal GnuPG
  creados por esta prueba, comprobando sus rutas completas. Cerrar primero el agente de ese
  almacén (`gpgconf --kill gpg-agent`, con `GNUPGHOME` aún apuntando a él). No borrar el almacén
  habitual, los soportes de custodia, el certificado de revocación ni el artefacto cifrado original.
- Vaciar las variables de sesión: `unset DATABASE_URL GSB_COPIA_FRASE_CLAVE GNUPGHOME`.
  Borrar archivos en un SSD no garantiza por sí solo su eliminación física; de ahí el requisito
  de disco cifrado y entorno desechable.

La constancia de la prueba incluirá fecha, responsable autorizado, ejecución y commit de origen,
hash del artefacto, ID público/huella de la clave contrastada, niveles superados, recuentos,
presencia de ambos buckets (o cero fotos), versión de PostgreSQL/GnuPG/Node y limpieza realizada.
Sin datos personales. La identidad de las personas custodias se conserva en el registro interno
de VXG, fuera del repositorio público.

## Recuperación real: autorización y elementos que faltan

La restauración local no publica datos ni devuelve el servicio a producción. Ante una pérdida
real hay que inventariar primero qué sigue existiendo, fijar un punto de recuperación y aprobar
un plan específico. No cargar sobre tablas con datos, no truncar producción y no sobrescribir
objetos de Storage automáticamente. La recepción y el servicio se gestionarán conforme a la
decisión autorizada para ese incidente.

Las filas de `gsb.configuracion` pueden incluir plazos y aprobaciones de conservación. Si en un
destino real siguen existiendo trabajos programados, cargar esas filas podría cambiar lo que
harán en su siguiente ejecución. El plan autorizado debe revisar esa interacción **antes** de
cualquier carga. La restauración local no autoriza a aprobar plazos, activar purgas, desactivar
protecciones ni alterar trabajos productivos para facilitar una recuperación.

| Elemento                                                                              | Copiado por este sistema                                    | Tratamiento pendiente en recuperación real                                                                                                              |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tablas `gsb` y fotografías de los dos buckets                                         | Sí                                                          | Validar primero la restauración local y planificar carga/rutas y reconciliación sin sobrescrituras                                                      |
| Esquema, funciones, políticas y cambios de P-40/SQL 17                                | En las migraciones versionadas, no en los archivos de datos | Aplicar el esquema correcto al destino autorizado; la emulación local no se instala en Supabase                                                         |
| `gsb.miembros_equipo` (roles de la aplicación)                                        | Sus filas sí                                                | No equivalen a recuperar cuentas: reconciliar sus UUID con las cuentas existentes o nuevas; conservar auditoría histórica                               |
| Usuarios Supabase Auth, contraseñas, sesiones y secretos MFA/TOTP                     | No                                                          | Si el proyecto se conserva, revisar sus cuentas sin restablecerlas preventivamente; en otro proyecto, altas/revinculación y MFA nuevos con autorización |
| Roles de acceso al panel Supabase, pertenencia a organización y segundo administrador | No                                                          | Incorporación por invitación y aceptación personal; sin compartir cuentas ni factores                                                                   |
| Secretos Edge/GitHub, contraseña de `gsb_copias`, SMTP y certificados de terceros     | No                                                          | Recuperación desde custodias separadas o sustitución autorizada; no leerlos de chats ni repositorios                                                    |
| DNS, dominio, despliegues Edge/Pages, cron y aprobación de purgas                     | No como configuración operativa completa                    | Inventario y reconstrucción específica; no activar calendarios, recepción, copias o purgas por restaurar filas                                          |

La tabla de clave pública sí puede estar entre los datos de `gsb`; ello no recupera la clave
privada ni activa automáticamente la credencial de copias. Un `gsb.miembros_equipo` restaurado
sin cuentas Auth válidas no constituye un administrador operativo. El segundo administrador
debe completar personalmente su invitación y TOTP. Este procedimiento no restablece contraseñas
ni MFA y no concede nuevos roles en producción.

## Criterio de aceptación y pendientes

**Preparación terminada:** procedimiento revisado, salvaguardas probadas con datos ficticios,
esquema de P-40 presente y documentación enlazada desde el inventario de pendientes.

**Primera copia real recuperable:** artefacto completo identificado, clave VXG recuperada desde
custodia independiente, cuatro niveles superados y limpieza registrada. La activación automática
depende además de los requisitos de `docs/copias-de-seguridad.md`, cuotas, configuración y
autorizaciones. No se deduce de un ensayo local ni de que el workflow esté verde.

**Pendiente con el titular solo en móvil:** custodia y prueba real de la clave, primer artefacto
real y restauración en ordenador de confianza. La invitación del segundo administrador y los
datos de SMTP se preparan por separado; no son requisitos que se resuelvan exportando secretos
MFA ni incorporándolos al archivo de copia.
