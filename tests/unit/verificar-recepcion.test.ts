import { describe, expect, it } from 'vitest';
import {
  interpretarServidor,
  interpretarWeb,
  // @ts-expect-error -- módulo JavaScript sin tipos
} from '../../scripts/verificar-recepcion.mjs';

describe('verificar-recepcion (GSB-124): interpreta el estado sin registrar nada', () => {
  it('servidor: 503 con mensaje de cierre = cerrada; 400 de formato = abierta', () => {
    expect(
      interpretarServidor(503, {
        error: 'La recepción de incidencias está cerrada temporalmente. Inténtalo más adelante.',
      }),
    ).toBe('cerrada');
    expect(interpretarServidor(400, { error: 'Formato de envío no válido.' })).toBe('abierta');
    expect(interpretarServidor(503, { error: 'Servicio no configurado.' })).toBe('desconocido');
    expect(interpretarServidor(500, null)).toBe('desconocido');
    expect(interpretarServidor(201, { codigo_publico: 'x' })).toBe('desconocido');
  });

  it('web: aviso sin formulario = cerrada; formulario sin aviso = abierta', () => {
    expect(interpretarWeb('<h2>Recepción temporalmente cerrada</h2>')).toBe('cerrada');
    expect(interpretarWeb('<form novalidate="">…</form>')).toBe('abierta');
    expect(interpretarWeb('<p>nada</p>')).toBe('desconocido');
  });

  it('el script nunca envía datos de una incidencia', async () => {
    const { readFileSync } = await import('node:fs');
    const codigo = readFileSync('scripts/verificar-recepcion.mjs', 'utf8');
    expect(codigo).not.toMatch(/FormData|multipart|"datos"|titulo/);
    expect(codigo).toContain("'Content-Type': 'text/plain'");
  });
});
