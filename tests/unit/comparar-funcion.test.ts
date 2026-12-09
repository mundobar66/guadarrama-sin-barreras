import { describe, expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { comparar } from '../../scripts/comparar-funcion-desplegada.mjs';

describe('comparar-funcion-desplegada (GSB-204)', () => {
  it('coincide con el mismo código, también con fines de línea CRLF', () => {
    const r = comparar('a\nb\n', 'a\r\nb\r\n');
    expect(r.coincide).toBe(true);
    expect(r.shaAutorizado).toBe(r.shaDesplegado);
    expect(r.diferencias).toEqual([]);
  });

  it('detecta cualquier diferencia y muestra la línea', () => {
    const r = comparar('a\nb\nc', 'a\nB\nc\nd');
    expect(r.coincide).toBe(false);
    expect(r.diferencias).toEqual([
      { linea: 2, autorizado: 'b', desplegado: 'B' },
      { linea: 4, autorizado: '', desplegado: 'd' },
    ]);
  });
});
