import type { Metadata } from 'next';
import { CargadorPanel } from '@/components/gestion/CargadorPanel';

export const metadata: Metadata = {
  title: 'Gestión',
  robots: { index: false, follow: false },
};

export default function Gestion() {
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Panel de moderación</h1>
      <p className="texto-legible mt-4">
        Acceso reservado al equipo de moderación. Requiere verificación en dos pasos.
      </p>
      <div className="mt-8">
        <CargadorPanel />
      </div>
    </div>
  );
}
