import type { Metadata } from 'next';
import { CargadorActivacion } from '@/components/gestion/CargadorActivacion';

export const metadata: Metadata = {
  title: 'Activar la cuenta del equipo',
  robots: { index: false, follow: false },
  // La dirección puede contener un token: nunca se envía como «Referer» a otros sitios.
  referrer: 'no-referrer',
};

export default function ActivarCuentaEquipo() {
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Activar la cuenta del equipo</h1>
      <p className="texto-legible mt-4">
        Página reservada al equipo de moderación para crear o restablecer la contraseña.
      </p>
      <div className="mt-8">
        <CargadorActivacion />
      </div>
    </div>
  );
}
