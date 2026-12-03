/**
 * DATOS SINTÉTICOS DE PRUEBA. Solo se usan en tests/ (unitarias y e2e con peticiones
 * interceptadas). No se publican ni se incluyen en la web. Todos van marcados como PRUEBA.
 */
export function filaPrueba(n: number, cambios: Record<string, unknown> = {}) {
  const estados = ['publicada', 'documentada', 'comunicada', 'en_proceso', 'solucionada'];
  return {
    codigo_publico: `GSB-2026-${String(n).padStart(6, '0')}`,
    titulo: `PRUEBA ${n}: barrera ficticia de ejemplo`,
    descripcion: `Incidencia ficticia número ${n}, creada solo para pruebas automáticas.`,
    lat: 40.66 + (n % 10) * 0.004,
    lng: -4.1 + Math.floor(n / 10) * 0.004,
    referencia_lugar: `Lugar ficticio ${n}`,
    estado: estados[n % estados.length],
    categorias: n % 2 ? ['aceras-pavimentos'] : ['barreras-visuales', 'senalizacion-iluminacion'],
    perfiles_afectados:
      n % 3 ? ['movilidad_reducida'] : ['discapacidad_visual', 'personas_mayores'],
    publicada_en: `2026-11-${String((n % 28) + 1).padStart(2, '0')}T10:00:00+00:00`,
    actualizada_en: '2026-12-01T10:00:00+00:00',
    solucionada_en:
      estados[n % estados.length] === 'solucionada' ? '2026-12-02T10:00:00+00:00' : null,
    nota_publica: null,
    ...cambios,
  };
}

export const listaPrueba = (total: number) =>
  Array.from({ length: total }, (_, i) => filaPrueba(i + 1));

export function detallePrueba(n: number) {
  return {
    ...filaPrueba(n, { estado: 'solucionada', solucionada_en: '2026-12-02T10:00:00+00:00' }),
    nota_publica: 'PRUEBA: nota pública ficticia.',
    fotos: [
      {
        tipo: 'antes',
        ruta: 'prueba/antes-1.jpg',
        texto_alternativo: 'PRUEBA: acera ficticia con un bordillo alto',
      },
      {
        tipo: 'despues',
        ruta: 'prueba/despues-1.jpg',
        texto_alternativo: 'PRUEBA: la misma acera ficticia con un rebaje',
      },
      {
        tipo: 'antes',
        ruta: '../secreto.jpg',
        texto_alternativo: 'ruta maliciosa que debe descartarse',
      },
    ],
    actuaciones: [
      {
        autor: 'vxg',
        descripcion: 'PRUEBA: VXG documenta la barrera.',
        fecha: '2026-11-05',
        acreditada: false,
      },
      {
        autor: 'ayuntamiento',
        descripcion: 'PRUEBA: el Ayuntamiento instala un rebaje.',
        fecha: '2026-11-20',
        acreditada: true,
      },
    ],
    historial: [
      { estado: 'publicada', fecha: '2026-11-02T10:00:00+00:00' },
      { estado: 'comunicada', fecha: '2026-11-10T10:00:00+00:00' },
      { estado: 'solucionada', fecha: '2026-12-02T10:00:00+00:00' },
    ],
  };
}
