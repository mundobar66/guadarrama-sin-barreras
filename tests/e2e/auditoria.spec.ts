import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { CODIGO_DETALLE, EN_REMOTO, TOTAL_PRUEBA, URL_DATOS, expect, test } from './fixtures';
import { simularGestion, type EstadoGestion } from './simulacion-gestion';

/**
 * Auditoría automatizada ampliada (GSB-083, F6; GSB-089). Recorre las rutas y estados
 * relevantes con DATOS SIMULADOS (ADR-0017) y comprueba lo que una herramienta puede medir:
 * teclado (orden, foco visible, trampas), reflujo a 320/390 px, texto al 200 %, espaciado de
 * texto, tamaño de los objetivos, estructura y axe. NO sustituye a la auditoría manual
 * (ver docs/auditoria-accesibilidad.md) ni acredita la conformidad con WCAG 2.2 AA.
 */
test.skip(EN_REMOTO, 'requiere la compilación de pruebas (API interceptada)');

const ETIQUETAS_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const RECIBO = {
  codigo_publico: 'GSB-2026-000123',
  codigo_seguimiento: 'PRUEBA-AAAA-BBBB',
  fotos_recibidas: 0,
  fotos_enviadas: 0,
};

type Estado = {
  nombre: string;
  ruta: string;
  /** Prepara rutas simuladas antes de navegar. */
  antes?: (page: Page) => Promise<unknown>;
  /** Lleva la página al estado y espera a que esté lista. */
  listo: (page: Page) => Promise<void>;
};

const h1 = (nombre: string | RegExp) => async (page: Page) => {
  await expect(page.getByRole('heading', { level: 1, name: nombre })).toBeVisible();
};
const recuento = (page: Page) => page.getByTestId('recuento');

const gestion = (estado: EstadoGestion, encabezado: RegExp): Estado => ({
  nombre: `gestión: ${estado}`,
  ruta: 'gestion/',
  antes: (page) => simularGestion(page, estado),
  listo: async (page) => {
    await expect(page.getByRole('heading', { name: encabezado }).first()).toBeVisible();
  },
});

const ESTADOS: Estado[] = [
  {
    nombre: 'portada con mapa y listado',
    ruta: './',
    listo: async (page) => {
      await expect(recuento(page)).toHaveText(`${TOTAL_PRUEBA} incidencias publicadas.`);
      await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible();
    },
  },
  {
    nombre: 'portada filtrada con resultados',
    ruta: './?estado=solucionada',
    listo: async (page) => {
      await expect(recuento(page)).toHaveText('6 de 30 cumplen los filtros.');
      await expect(
        page.getByRole('list', { name: 'Incidencias' }).getByRole('listitem'),
      ).toHaveCount(6);
    },
  },
  {
    nombre: 'ficha de incidencia',
    ruta: `incidencia/?id=${CODIGO_DETALLE}`,
    listo: h1('PRUEBA 7: barrera ficticia de ejemplo'),
  },
  {
    nombre: 'ficha inexistente',
    ruta: 'incidencia/?id=GSB-2026-999999',
    listo: h1('Incidencia no encontrada'),
  },
  {
    nombre: 'comunicar: formulario',
    ruta: 'comunicar/',
    listo: h1('Comunicar un problema de accesibilidad'),
  },
  {
    nombre: 'comunicar: con errores',
    ruta: 'comunicar/',
    listo: async (page) => {
      await page.getByRole('button', { name: 'Enviar la comunicación' }).click();
      await expect(page.getByTestId('resumen-errores')).toBeVisible();
    },
  },
  {
    nombre: 'comunicar: recibo y código de seguimiento',
    ruta: 'comunicar/',
    antes: (page) =>
      page.route(`${URL_DATOS}/functions/v1/enviar-incidencia`, (r) =>
        r.fulfill({ status: 201, json: RECIBO }),
      ),
    listo: async (page) => {
      await page.getByRole('button', { name: 'Usar el centro del mapa como ubicación' }).click();
      await page.getByLabel('¿Qué dificultad has detectado? *').selectOption('otras');
      await page.getByLabel('Título breve *').fill('PRUEBA auditoría');
      await page
        .getByLabel('Cuéntanos qué problema has encontrado *')
        .fill('PRUEBA: descripción sintética, no es real');
      await page.getByLabel('He leído la información de privacidad. *').check();
      await page.getByRole('button', { name: 'Enviar la comunicación' }).click();
      await expect(page.getByTestId('codigo-seguimiento')).toHaveText('PRUEBA-AAAA-BBBB');
    },
  },
  gestion('acceso', /Acceso del equipo de moderación/),
  gestion('mfa-codigo', /Verificación en dos pasos/),
  gestion('sin-rol', /.+/),
  gestion('bandeja', /Incidencias pendientes de revisión/),
  {
    nombre: 'gestión: activar sin enlace',
    ruta: 'gestion/activar/',
    listo: h1('Activar la cuenta del equipo'),
  },
  { nombre: 'el proyecto', ruta: 'proyecto/', listo: h1('El proyecto') },
  { nombre: 'cómo participar', ruta: 'como-participar/', listo: h1('Cómo participar') },
  { nombre: 'accesibilidad', ruta: 'accesibilidad/', listo: h1('Accesibilidad') },
  { nombre: 'privacidad', ruta: 'privacidad/', listo: h1('Información de privacidad') },
  { nombre: 'normas', ruta: 'normas/', listo: h1('Normas de publicación y moderación') },
  { nombre: 'aviso legal', ruta: 'aviso-legal/', listo: h1('Aviso legal') },
  { nombre: 'consultar mi incidencia', ruta: 'seguimiento/', listo: h1('Consultar mi incidencia') },
  {
    nombre: 'recuperar mis incidencias',
    ruta: 'seguimiento/recuperar/',
    listo: h1('Recuperar mis incidencias'),
  },
  { nombre: 'página 404', ruta: 'no-existe/', listo: h1('Página no encontrada') },
];

async function abrir(page: Page, e: Estado) {
  await e.antes?.(page);
  await page.goto(e.ruta);
  await e.listo(page);
  // Deja que terminen los efectos que mueven el foco tras pintar (p. ej. al encabezado).
  await page.waitForLoadState('networkidle');
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))),
  );
}

/** Desbordamiento horizontal del documento, en px (0 si no hay). */
const desbordamiento = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Elementos con texto recortado: contenido mayor que la caja con `overflow` oculto. */
const recortados = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => el.offsetParent !== null)
      .filter((el) => !el.closest('.leaflet-container, .sr-only, [aria-hidden="true"]'))
      .filter((el) => {
        const s = getComputedStyle(el);
        const oculta = (v: string) => v === 'hidden' || v === 'clip';
        if (!oculta(s.overflowX) && !oculta(s.overflowY)) return false;
        if (!el.textContent?.trim()) return false;
        return el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
      })
      .map((el) => `${el.tagName}.${el.className}: ${el.textContent!.trim().slice(0, 40)}`),
  );

/** Objetivos de puntero menores de 24×24 px que no son enlaces dentro de un texto (2.5.8). */
const objetivosPequenos = (page: Page) =>
  page.evaluate(() => {
    const sel =
      'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [tabindex="0"]';
    const objetivos = [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((el) => el.offsetParent !== null || el.getClientRects().length > 0)
      .filter((el) => !el.closest('[aria-hidden="true"]'))
      .filter((el) => {
        // Excepción «en línea»: enlace dentro de una frase o bloque de texto.
        if (el.tagName !== 'A') return true;
        const padre = el.parentElement!;
        const texto = (padre.textContent ?? '').replace(el.textContent ?? '', '').trim();
        return getComputedStyle(el).display !== 'inline' || texto.length === 0;
      })
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0);
    const centro = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    const pequeno = (r: DOMRect) => r.width < 24 || r.height < 24;
    // Excepción de espaciado: el círculo de 24 px centrado en el objetivo no corta a otro
    // objetivo ni al círculo de otro objetivo pequeño.
    const distanciaARect = (p: { x: number; y: number }, r: DOMRect) =>
      Math.hypot(
        Math.max(r.left - p.x, 0, p.x - r.right),
        Math.max(r.top - p.y, 0, p.y - r.bottom),
      );
    return objetivos
      .filter(({ r }) => pequeno(r))
      .filter(({ el, r }) => {
        const c = centro(r);
        return objetivos.some(({ el: otro, r: ro }) => {
          if (otro === el || otro.contains(el) || el.contains(otro)) return false;
          if (pequeno(ro)) {
            const co = centro(ro);
            return Math.hypot(c.x - co.x, c.y - co.y) < 24;
          }
          return distanciaARect(c, ro) < 12;
        });
      })
      .map(
        ({ el, r }) =>
          `${el.tagName} «${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}» ${Math.round(r.width)}×${Math.round(r.height)}`,
      );
  });

type Paso = {
  descripcion: string;
  visible: boolean;
  indicador: boolean;
  tapado: boolean;
  orden: boolean;
};

/** Describe el elemento con foco: visibilidad, indicador de foco, ocultación y orden. */
const pasoFoco = (page: Page) =>
  page.evaluate(async (): Promise<Paso | null> => {
    // WebKit desplaza la vista al elemento con foco de forma asíncrona: se mide tras dos fotogramas.
    await new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo)));
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    // Firefox: el foco pasa a la interfaz del navegador y `activeElement` sigue en el último elemento.
    if (!document.hasFocus()) return null;
    const w = window as unknown as { __anterior?: Element; __inicio?: Element };
    // Firefox sin interfaz no tiene barra a la que salir: vuelve al primer elemento. Eso es salir
    // de la página (cerrar el ciclo), no una trampa.
    if (el === w.__inicio) return null;
    // Firefox sin interfaz deja el foco en el último elemento al pulsar Tab: si no avanza y es el
    // último enfocable de la página, se ha llegado al final. En cualquier otro elemento, es trampa.
    if (el === w.__anterior) {
      const enfocables = [
        ...document.querySelectorAll<HTMLElement>(
          'a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex]',
        ),
      ].filter((e) => e.tabIndex >= 0 && !e.hasAttribute('disabled') && e.getClientRects().length);
      if (enfocables.at(-1) === el) return null;
    }
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const visible =
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.right > 0 &&
      r.top < window.innerHeight &&
      r.left < window.innerWidth;
    const indicador =
      (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || s.boxShadow !== 'none';
    // 2.4.11: el centro del elemento no está tapado por otro elemento ajeno.
    const cx = Math.min(Math.max(r.left + r.width / 2, 0), window.innerWidth - 1);
    const cy = Math.min(Math.max(r.top + r.height / 2, 0), window.innerHeight - 1);
    const encima = document.elementFromPoint(cx, cy);
    const tapado =
      !!encima &&
      !el.contains(encima) &&
      !encima.contains(el) &&
      !(el.tagName === 'INPUT' && encima.tagName === 'LABEL');
    const orden =
      !w.__anterior ||
      !!(w.__anterior.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    w.__anterior = el;
    const nombre = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40);
    return {
      descripcion: `${el.tagName}#${el.id} «${nombre}»`,
      visible,
      indicador,
      tapado,
      orden,
    };
  });

/** Recorre la página con Tab hasta salir de ella; devuelve los pasos y si quedó atrapado. */
async function recorrerConTab(page: Page, maximo = 250) {
  const pasos: Paso[] = [];
  for (let i = 0; i < maximo; i++) {
    await page.keyboard.press('Tab');
    const p = await pasoFoco(page);
    if (!p) return { pasos, atrapado: false };
    pasos.push(p);
  }
  return { pasos, atrapado: true };
}

test.describe('estructura de todas las rutas y estados', () => {
  for (const e of ESTADOS) {
    test(`un h1, landmarks, lang y título: ${e.nombre}`, async ({ page }) => {
      await abrir(page, e);
      await expect(page.locator('html')).toHaveAttribute('lang', 'es');
      await expect(page).toHaveTitle(/\S/);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.getByRole('banner')).toHaveCount(1);
      await expect(page.getByRole('main')).toHaveCount(1);
      await expect(page.getByRole('contentinfo')).toHaveCount(1);
      await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(1);
      // Sin tabindex positivo (rompería el orden del foco).
      expect(
        await page.locator('[tabindex]:not([tabindex="0"]):not([tabindex^="-"])').count(),
      ).toBe(0);
      const axe = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
      expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toEqual([]);
    });
  }
});

test.describe('teclado: orden, foco visible y sin trampas (2.1.1, 2.1.2, 2.4.3, 2.4.7, 2.4.11)', () => {
  for (const e of ESTADOS) {
    test(`recorrido completo con Tab: ${e.nombre}`, async ({ page }) => {
      await abrir(page, e);
      // Empieza desde el principio del documento.
      // Reinicia el punto de partida de la navegación secuencial al principio del documento.
      await page.evaluate(() => {
        document.body.tabIndex = -1;
        document.body.focus();
        document.body.removeAttribute('tabindex');
        window.scrollTo(0, 0);
      });
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: 'Saltar al contenido principal' })).toBeFocused();
      await page.evaluate(() => {
        const w = window as unknown as { __anterior?: Element; __inicio?: Element };
        w.__anterior = document.activeElement!;
        w.__inicio = document.activeElement!;
      });
      const { pasos, atrapado } = await recorrerConTab(page);
      expect(
        atrapado,
        `el foco no sale de la página: posible trampa. Últimos pasos: ${pasos
          .slice(-4)
          .map((p) => p.descripcion)
          .join(' → ')}`,
      ).toBe(false);
      expect(pasos.length).toBeGreaterThan(3);
      expect(pasos.filter((p) => !p.visible).map((p) => p.descripcion)).toEqual([]);
      expect(pasos.filter((p) => !p.indicador).map((p) => p.descripcion)).toEqual([]);
      expect(pasos.filter((p) => p.tapado).map((p) => p.descripcion)).toEqual([]);
      expect(pasos.filter((p) => !p.orden).map((p) => p.descripcion)).toEqual([]);
      // Y hacia atrás: Mayús+Tab también recorre sin quedar atrapado.
      let atras = 0;
      while (atras < 250) {
        await page.keyboard.press('Shift+Tab');
        atras += 1;
        // Fuera del documento, o (Firefox sin interfaz) detenido en el «Saltar al contenido», que es
        // el primer elemento enfocable: se ha llegado al principio.
        const activo = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return 'BODY';
          const w = window as unknown as { __inicio?: Element; __atras?: Element };
          const quieto = el === w.__atras;
          w.__atras = el;
          return quieto && el === w.__inicio ? 'BODY' : el.tagName;
        });
        if (activo === 'BODY') break;
      }
      expect(atras).toBeLessThan(250);
    });
  }
});

test.describe('reflujo, texto ampliado y espaciado (1.4.4, 1.4.10, 1.4.12)', () => {
  test.skip(({ isMobile }) => isMobile, 'fija su propio viewport: basta con un proyecto');

  for (const e of ESTADOS) {
    test(`sin desbordamiento ni recortes a 320 y 390 px: ${e.nombre}`, async ({ page }) => {
      for (const ancho of [320, 390]) {
        await page.setViewportSize({ width: ancho, height: 740 });
        await abrir(page, e);
        expect(await desbordamiento(page), `${ancho} px`).toBeLessThanOrEqual(0);
        expect(await recortados(page), `${ancho} px`).toEqual([]);
      }
    });

    test(`texto al 200 % y espaciado de texto WCAG 1.4.12: ${e.nombre}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await abrir(page, e);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      expect(await desbordamiento(page), 'texto al 200 %').toBeLessThanOrEqual(0);
      expect(await recortados(page), 'texto al 200 %').toEqual([]);

      await page.setViewportSize({ width: 390, height: 740 });
      await page.addStyleTag({
        content: `html { font-size: 100% !important; }
          * { line-height: 1.5 !important; letter-spacing: 0.12em !important;
              word-spacing: 0.16em !important; }
          p { margin-bottom: 2em !important; }`,
      });
      expect(await desbordamiento(page), 'espaciado 1.4.12').toBeLessThanOrEqual(0);
      expect(await recortados(page), 'espaciado 1.4.12').toEqual([]);
    });
  }
});

test.describe('tamaño de los objetivos (2.5.8)', () => {
  for (const e of ESTADOS) {
    test(`todos los objetivos miden al menos 24×24 px: ${e.nombre}`, async ({ page }) => {
      await abrir(page, e);
      expect(await objetivosPequenos(page)).toEqual([]);
    });
  }
});

test.describe('mapa, filtros y listado con resultados a 390 px (GSB-089)', () => {
  test('se usan con teclado y muestran los resultados simulados', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./');
    await expect(recuento(page)).toHaveText(`${TOTAL_PRUEBA} incidencias publicadas.`);
    await expect(page.getByTestId('mapa-leaflet')).toBeVisible();
    const estado = page.getByRole('combobox', { name: 'Estado', exact: true });
    await estado.focus();
    await estado.selectOption('solucionada');
    await expect(recuento(page)).toHaveText('6 de 30 cumplen los filtros.');
    const items = page.getByRole('list', { name: 'Incidencias' }).getByRole('listitem');
    await expect(items).toHaveCount(6);
    await items
      .first()
      .getByRole('button', { name: /^Ver en el mapa/ })
      .focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.leaflet-popup')).toBeVisible();
    // La ventana del mapa cabe en la pantalla y no provoca desbordamiento.
    const caja = await page.locator('.leaflet-popup').boundingBox();
    expect(caja!.width).toBeLessThanOrEqual(390);
    expect(await desbordamiento(page)).toBeLessThanOrEqual(0);
    // Escape cierra la ventana y devuelve el foco al marcador de origen (defecto corregido).
    await page.keyboard.press('Escape');
    await expect(page.locator('.leaflet-popup')).toHaveCount(0);
    await expect(page.locator('.leaflet-marker-icon:focus')).toHaveCount(1);
    // Con el foco dentro de la ventana, Escape también la cierra sin perder el foco.
    await page.keyboard.press('Enter');
    const ficha = page
      .locator('.leaflet-popup')
      .getByRole('link', { name: 'Ver la ficha completa' });
    await ficha.focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('.leaflet-popup')).toHaveCount(0);
    await expect(page.locator('.leaflet-marker-icon:focus')).toHaveCount(1);
  });
});

test.describe('movimiento reducido (2.3.3)', () => {
  test('sin animaciones ni transiciones en la portada y en el selector de ubicación', async ({
    browser,
  }) => {
    const contexto = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await contexto.newPage();
    await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ status: 204 }));
    await page.route(`${URL_DATOS}/**`, (r) => r.fulfill({ json: [] }));
    for (const ruta of ['./', 'comunicar/']) {
      await page.goto(ruta);
      await expect(page.locator('.leaflet-container')).toBeVisible();
      await expect(page.locator('.leaflet-container.leaflet-fade-anim'), ruta).toHaveCount(0);
      const animados = await page.evaluate(
        () =>
          [...document.querySelectorAll<HTMLElement>('*')]
            .map((el) => getComputedStyle(el))
            .filter(
              (s) =>
                s.transitionDuration.split(',').some((d) => parseFloat(d) > 0.01) ||
                s.animationDuration.split(',').some((d) => parseFloat(d) > 0.01),
            ).length,
      );
      expect(animados, ruta).toBe(0);
    }
    await contexto.close();
  });
});
