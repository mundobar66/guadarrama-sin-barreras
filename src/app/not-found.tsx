import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Página no encontrada' };

export default function NoEncontrada() {
  return (
    <div className="contenedor py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Página no encontrada</h1>
      <p className="texto-legible mt-4 text-lg">La página que buscas no existe o se ha movido.</p>
      <p className="mt-6">
        <Link href="/" className="boton boton-primario">
          Volver al inicio
        </Link>
      </p>
    </div>
  );
}
