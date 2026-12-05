# ADR-0021 · Puesta en servicio con recepción condicionada y copias cifradas (GSB-106)

- **Estado:** aceptada (GSB-106).
- **Fecha:** 2026-12-05.

## Contexto

- La persona titular autorizó la puesta en marcha de la página pública.
- Las bases jurídicas del tratamiento siguen sin confirmar.
- El responsable es un partido político.
- El plan gratuito de Supabase no tiene copias de seguridad gestionadas.

## Decisión

1. **Recepción condicionada a los datos legales.** `legalConfirmado()` exige responsable, correo y
   las dos bases jurídicas (`baseJuridicaGestion`, `baseJuridicaAbusos`). Sin ellas, `/comunicar/`
   muestra «Recepción temporalmente cerrada» y no carga el formulario. El resto de la web se
   publica (`sitio.enDesarrollo = false`). Las pruebas e2e usan datos legales ficticios inyectados
   (ADR-0017), así que el formulario se sigue probando.
2. **Copias de seguridad:**
   - GitHub Actions programado: `pg_dump` solo de datos de `gsb`, más las fotos públicas;
   - AES-256 simétrico con GnuPG;
   - restauración de prueba del archivo **cifrado** en cada ejecución, comparando filas;
   - artefacto de 90 días;
   - secretos en un entorno restringido a `main`.

   Coste cero.

## Alternativas descartadas

- **Cifrado asimétrico (age o GPG con clave pública).** Es más robusto, pero generar y custodiar
  la clave privada exige un ordenador, y la persona titular trabaja desde el teléfono. Se puede
  adoptar más adelante sin cambiar el resto.
- **Guardar las copias en otro repositorio privado.** No se pueden modificar otros repositorios.
- **Copiar la cuarentena con `service_role`.** Llevaría la clave más sensible a GitHub. Se
  descarta.

## Consecuencias

- La recepción se abre cambiando solo dos datos, revisados en una PR.
- Una copia que no se pueda restaurar hace fallar el flujo y queda a la vista.
- Si se pierde la frase de paso, las copias son irrecuperables.
- La credencial de la base de datos queda en GitHub, limitada a `main` (mejora: rol de solo
  lectura, P-41).
