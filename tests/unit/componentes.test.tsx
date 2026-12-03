import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AvisoDesarrollo } from '@/components/AvisoDesarrollo';
import { LogoReservado } from '@/components/LogoReservado';
import { MapaReservado } from '@/components/MapaReservado';
import { sitio } from '@/config/site';

describe('componentes base', () => {
  it('el logotipo es solo un espacio reservado, sin imagen', () => {
    render(<LogoReservado />);
    const logo = screen.getByRole('img', { name: /espacio reservado para el logotipo/i });
    expect(logo.tagName).toBe('SPAN');
    expect(logo.querySelector('img, svg')).toBeNull();
  });

  it('el aviso identifica la versión en desarrollo', () => {
    render(<AvisoDesarrollo />);
    expect(screen.getByText(/versión en desarrollo/i)).toHaveTextContent(sitio.version);
  });

  it('el espacio del mapa es una región con título y no contiene incidencias', () => {
    render(<MapaReservado />);
    const region = screen.getByRole('region', { name: 'Mapa de barreras de Guadarrama' });
    expect(region).toBeInTheDocument();
    expect(region).toHaveTextContent(/todavía no está disponible/i);
  });
});

describe('configuración', () => {
  it('la versión es de desarrollo', () => {
    expect(sitio.version).toMatch(/-dev$/);
    expect(sitio.enDesarrollo).toBe(true);
  });
});
