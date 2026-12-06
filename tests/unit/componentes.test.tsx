import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AvisoDesarrollo } from '@/components/AvisoDesarrollo';
import { LogoVXG } from '@/components/LogoVXG';
import { FiltrosIncidencias } from '@/components/incidencias/FiltrosIncidencias';
import { EtiquetaEstado, htmlMarcador } from '@/components/incidencias/IconoEstado';
import { Leyenda } from '@/components/incidencias/Leyenda';
import { ListadoIncidencias } from '@/components/incidencias/ListadoIncidencias';
import { basePath } from '@/config/base-path';
import { sitio } from '@/config/site';
import { validarIncidencia } from '@/lib/incidencias/api';
import { FILTROS_VACIOS } from '@/lib/incidencias/filtros';
import type { IncidenciaPublica } from '@/lib/incidencias/tipos';
import { listaPrueba } from '../datos-prueba/incidencias';

const lista = (n: number) => listaPrueba(n).map(validarIncidencia) as IncidenciaPublica[];

describe('identidad corporativa', () => {
  it('el logotipo oficial tiene texto alternativo y se sirve bajo la ruta base', () => {
    render(<LogoVXG />);
    const logo = screen.getByRole('img', { name: 'Vecinos por Guadarrama' });
    // Ruta base de la compilación: "/guadarrama-sin-barreras" (GitHub Pages) o "" (dominio propio).
    expect(logo.getAttribute('src')).toBe(`${basePath}/marca/logo-vxg-160.jpg`);
    expect(logo.getAttribute('srcset')).toContain(`${basePath}/marca/logo-vxg-320.jpg 320w`);
  });

  it('puesta en servicio (GSB-106): sin franja de «versión en desarrollo»', () => {
    const { container } = render(<AvisoDesarrollo />);
    expect(sitio.enDesarrollo).toBe(false);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('estados', () => {
  it('la etiqueta de estado incluye texto, no solo color', () => {
    render(<EtiquetaEstado estado="en_proceso" />);
    expect(screen.getByText('En proceso')).toBeInTheDocument();
  });

  it('la leyenda explica los cinco estados y los grupos', () => {
    render(<Leyenda />);
    const region = screen.getByRole('region', { name: /leyenda/i });
    for (const n of [
      'Detectada',
      'Documentada',
      'Comunicada',
      'En proceso',
      'Solucionada',
      'Grupo',
    ]) {
      expect(within(region).getByText(`${n}.`)).toBeInTheDocument();
    }
  });

  it('el marcador del mapa solo contiene HTML estático e icono oculto a lectores', () => {
    const html = htmlMarcador('solucionada');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('bg-estado-solucionada');
    expect(html).not.toMatch(/<script|on\w+=/i);
  });
});

describe('filtros', () => {
  it('cada filtro tiene etiqueta y notifica el cambio', async () => {
    const onCambio = vi.fn();
    render(<FiltrosIncidencias filtros={FILTROS_VACIOS} onCambio={onCambio} />);
    await userEvent.selectOptions(
      screen.getByLabelText('Tipo de dificultad'),
      'barreras-cognitivas',
    );
    expect(onCambio).toHaveBeenCalledWith({ ...FILTROS_VACIOS, categoria: 'barreras-cognitivas' });
    expect(screen.getByLabelText('Estado')).toBeInTheDocument();
    expect(screen.getByLabelText('Personas afectadas')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quitar los filtros' })).toBeNull();
  });

  it('con filtros activos ofrece quitarlos', async () => {
    const onCambio = vi.fn();
    render(
      <FiltrosIncidencias
        filtros={{ ...FILTROS_VACIOS, estado: 'publicada' }}
        onCambio={onCambio}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Quitar los filtros' }));
    expect(onCambio).toHaveBeenCalledWith(FILTROS_VACIOS);
  });
});

describe('listado equivalente al mapa', () => {
  it('muestra cada incidencia con enlace a su ficha y botón para verla en el mapa', async () => {
    const onVerEnMapa = vi.fn();
    render(<ListadoIncidencias incidencias={lista(3)} onVerEnMapa={onVerEnMapa} />);
    const enlace = screen.getByRole('link', { name: 'PRUEBA 1: barrera ficticia de ejemplo' });
    expect(enlace.getAttribute('href')).toMatch(/\/incidencia\/?\?id=GSB-2026-000001$/);
    await userEvent.click(
      screen.getByRole('button', {
        name: 'Ver en el mapa la incidencia «PRUEBA 2: barrera ficticia de ejemplo»',
      }),
    );
    expect(onVerEnMapa).toHaveBeenCalledWith('GSB-2026-000002');
  });

  it('pagina de 20 en 20 y lleva el foco a la primera incidencia nueva', async () => {
    render(<ListadoIncidencias incidencias={lista(45)} />);
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(20);
    await userEvent.click(
      screen.getByRole('button', { name: /mostrar más incidencias \(25 restantes\)/i }),
    );
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(40);
    expect(
      screen.getByRole('link', { name: 'PRUEBA 21: barrera ficticia de ejemplo' }),
    ).toHaveFocus();
  });

  it('sin incidencias no muestra lista', () => {
    const { container } = render(<ListadoIncidencias incidencias={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('configuración', () => {
  it('versión de puesta en servicio (GSB-106)', () => {
    expect(sitio.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(sitio.enDesarrollo).toBe(false);
  });
});
