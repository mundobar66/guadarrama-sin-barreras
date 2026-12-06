# ADR-0022 · Copias de seguridad cifradas en origen con clave pública (GSB-139)

- **Estado:** aceptada para desarrollo (GSB-139). **Sin activar** en producción.
- **Fecha:** 2026-12-06.
- **Sustituye** la parte de copias de [ADR-0021](ADR-0021-puesta-en-servicio-y-copias.md).

## Contexto

- Work comprobó en GSB-129 dos problemas del diseño de GSB-106 y GSB-124:
  - las claves S3 de Supabase Storage son **globales**: leen, escriben y borran saltándose RLS;
  - el ejecutor de GitHub Actions trataba los datos **en claro**, sin DPA acreditado para la
    cuenta personal.
- Las copias se suspendieron (GSB-131).
- GSB-139 autorizó desarrollar la propuesta D de GSB-132 con estas condiciones:
  - sin claves S3, sin datos en claro en GitHub y sin servicios de pago;
  - sin depender de un ordenador encendido;
  - custodia independiente de la clave;
  - integridad, restauración, límites evaluados y rechazo de copias incompletas.

## Decisión

1. **Cifrado en la base de datos** con `pgcrypto` (`pgp_pub_encrypt_bytea`): OpenPGP, AES-256,
   integridad MDC y clave **pública RSA** de VXG. Esto obliga a usar una subclave de cifrado RSA,
   porque `pgcrypto` no admite curvas elípticas (verificado). Cada tabla de `gsb` se exporta en
   partes, en JSON por filas.
2. **`gsb_copias` solo exporta.** Pierde toda lectura de tablas y solo ejecuta
   `exportar_copia_cifrada`, `exportar_copia_fotos_esperadas` y `copias_clave_id`.
3. **Fotos sin claves S3:** la función `exportar-fotos` lee Storage dentro de Supabase, con la
   clave de servicio, y devuelve la foto cifrada por la base de datos. Las fotos se identifican
   por una huella opaca.
4. **GitHub verifica sin descifrar:**
   - SHA-256 del archivo y de cada archivo;
   - estructura completa;
   - cabecera OpenPGP de cada archivo (clave esperada, RSA y SEIPD).

   Sin la clave privada, la **restauración** se prueba **trimestralmente** fuera de GitHub
   (`restaurar`).

5. **Copias incompletas rechazadas:** no se genera ni se guarda ningún archivo y el flujo termina en
   rojo.
6. **Clave privada:** dos ejemplares en custodias independientes de VXG, con la frase separada.
   Nunca en GitHub, en Supabase ni en un chat.

## Alternativas descartadas

GSB-131 descartó las alternativas A, B, C y E (`docs/copias-de-seguridad.md`, historial):

- **Cifrado en GitHub con la clave pública (B):** los datos seguirían pasando en claro por el
  ejecutor.
- **Cifrar las fotos en la función con `openpgp.js`:** añade una dependencia y una segunda
  implementación criptográfica. Cifrar en la base de datos mantiene una sola implementación y una
  sola fuente para la clave.
- **Exportar también los datos a través de la función:** no garantiza una instantánea coherente
  entre tablas sin enviar toda la base en una sola respuesta.

## Consecuencias

- Una filtración de los secretos de GitHub solo expone texto cifrado.
- Se pierde la restauración diaria automática; la sustituye la prueba trimestral, que es
  organizativa.
- La pérdida de la clave privada hace irrecuperables las copias. Por eso hay dos ejemplares.
- Para activarlo hacen falta:
  - autorización;
  - un SQL manual propio de `20261208100000`;
  - la clave de VXG;
  - el despliegue de la función y sus secretos;
  - actualizar Privacidad;
  - la decisión de VXG sobre GitHub (P-47).
- Riesgo de almacenamiento: cada copia incluye todas las fotos. Si supera unos 500 MiB, la
  dirección decide entre reducir la retención, copiar las fotos cada semana o hacer copias
  incrementales.
