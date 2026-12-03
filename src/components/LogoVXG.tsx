import { basePath } from '@/config/base-path';

type Props = { className?: string; alt?: string };

/**
 * Logotipo oficial de Vecinos por Guadarrama (autorizado en GSB-010).
 *
 * Se usa el archivo recibido SIN MODIFICAR SU DISEÑO (public/marca/logo-vxg-original.jpg);
 * las versiones de 160 y 320 px son solo reducciones de tamaño para cargar más rápido.
 * El JPG tiene fondo blanco: sobre fondos oscuros se presenta sobre una placa blanca.
 * Ver docs/decisiones/ADR-0006-logotipo-y-marca.md.
 */
export function LogoVXG({ className = '', alt = 'Vecinos por Guadarrama' }: Props) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- exportación estática: next/image no optimiza y no añade basePath
    <img
      src={`${basePath}/marca/logo-vxg-160.jpg`}
      srcSet={`${basePath}/marca/logo-vxg-160.jpg 160w, ${basePath}/marca/logo-vxg-320.jpg 320w`}
      sizes="(min-width: 640px) 64px, 52px"
      width={160}
      height={158}
      alt={alt}
      data-testid="logo-vxg"
      className={`h-auto shrink-0 ${className}`}
    />
  );
}
