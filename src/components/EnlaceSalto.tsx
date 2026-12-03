/** Enlace de salto al contenido principal (WCAG 2.4.1). Visible al recibir foco. */
export function EnlaceSalto() {
  return (
    <a
      href="#contenido"
      className="sr-only z-50 rounded-md bg-azul-900 px-4 py-3 font-semibold text-blanco [--color-foco:var(--color-foco-oscuro)] focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:text-blanco"
    >
      Saltar al contenido principal
    </a>
  );
}
