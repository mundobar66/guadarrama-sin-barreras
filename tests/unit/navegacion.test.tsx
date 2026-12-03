import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NavegacionPrincipal } from '@/components/NavegacionPrincipal';
import { navegacionPrincipal } from '@/config/site';

vi.mock('next/navigation', () => ({ usePathname: () => '/proyecto' }));

describe('NavegacionPrincipal', () => {
  it('tiene un nombre accesible y todos los enlaces', () => {
    render(<NavegacionPrincipal />);
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    expect(nav).toBeInTheDocument();
    for (const { texto } of navegacionPrincipal) {
      expect(screen.getByRole('link', { name: texto, hidden: true })).toBeInTheDocument();
    }
  });

  it('marca la página actual con aria-current', () => {
    render(<NavegacionPrincipal />);
    expect(screen.getByRole('link', { name: 'El proyecto', hidden: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Inicio', hidden: true })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('el botón Menú abre y cierra la lista y refleja aria-expanded', async () => {
    const usuario = userEvent.setup();
    render(<NavegacionPrincipal />);
    const boton = screen.getByRole('button', { name: 'Menú' });
    const lista = document.getElementById(boton.getAttribute('aria-controls')!);
    expect(lista).not.toBeNull();
    expect(boton).toHaveAttribute('aria-expanded', 'false');

    await usuario.click(boton);
    expect(boton).toHaveAttribute('aria-expanded', 'true');

    await usuario.click(boton);
    expect(boton).toHaveAttribute('aria-expanded', 'false');
  });

  it('Escape cierra el menú y devuelve el foco al botón', async () => {
    const usuario = userEvent.setup();
    render(<NavegacionPrincipal />);
    const boton = screen.getByRole('button', { name: 'Menú' });
    await usuario.click(boton);
    await usuario.tab();
    expect(boton).not.toHaveFocus();

    await usuario.keyboard('{Escape}');
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    expect(boton).toHaveFocus();
  });
});
