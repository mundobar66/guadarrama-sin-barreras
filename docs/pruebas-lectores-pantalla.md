# Pruebas manuales de accesibilidad y con lectores de pantalla (P-02, P-03, P-09, P-20) · GSB-223

**Estado:** protocolo preparado; **pruebas no realizadas**. Hasta completar la auditoría manual
no se puede afirmar que la web cumple WCAG 2.2 AA.

## 1. Qué cubren ya las pruebas automáticas (VERIFICADO en el CI)

`tests/e2e/auditoria.spec.ts` y `accesibilidad.spec.ts` (axe-core, WCAG 2.0/2.1/2.2 A y AA) cubren
todas las páginas públicas: portada, mapa y listado, ficha, comunicar (formulario, errores y recibo),
consultar, recuperar, normas, aviso legal, privacidad, accesibilidad, proyecto, cómo participar,
404 y gestión. Comprueban:

- un `h1`, puntos de referencia, `lang` y título;
- el recorrido con Tab: orden, foco visible y sin trampas;
- reflujo a 320 px, texto al 200 % y espaciado WCAG 1.4.12;
- objetivos de 24×24 px o más;
- movimiento reducido.

Desde GSB-223 se ejecutan también en Firefox, WebKit (Safari) e iPhone 13 emulado (trabajo
«Firefox y WebKit» del CI). Las herramientas automáticas detectan alrededor de un tercio de los
problemas: **no sustituyen** a las pruebas siguientes.

## 2. Combinaciones que hay que probar

| Prioridad | Lector              | Dispositivo y navegador      | Activar                                                                   |
| --------- | ------------------- | ---------------------------- | ------------------------------------------------------------------------- |
| 1         | **TalkBack**        | Android con Chrome           | Ajustes → Accesibilidad → TalkBack (o mantener las dos teclas de volumen) |
| 2         | **VoiceOver**       | iPhone con Safari            | Ajustes → Accesibilidad → VoiceOver                                       |
| 3         | **NVDA** (gratuito) | Windows con Firefox o Chrome | nvaccess.org; Ctrl+Alt+N                                                  |
| 4         | VoiceOver           | Mac con Safari               | Cmd+F5                                                                    |

Gestos básicos de TalkBack: deslizar a la derecha o a la izquierda para pasar de un elemento a otro
y tocar dos veces para activar. Para cambiar de modo de navegación (encabezados, enlaces, controles),
deslizar hacia arriba o hacia abajo.

## 3. Tareas (cada persona anota «sí», «con dificultad» o «no», y qué oyó)

1. **Portada:** identificar el título, saltar al contenido con el primer enlace y recorrer los
   encabezados.
2. **Listado de incidencias:** filtrar por tipo y abrir una ficha **sin usar el mapa**.
3. **Mapa:** comprobar que el lector anuncia que existe un listado equivalente y que se puede salir
   del mapa sin quedar atrapado.
4. **Comunicar un problema** (con datos marcados como PRUEBA y **solo en un entorno de pruebas**,
   nunca en producción):
   - elegir la ubicación escribiendo la calle, sin arrastrar;
   - abrir y cerrar las ayudas «?» y comprobar que se lee su texto;
   - enviar con un campo vacío: ¿se anuncia el error y se lleva el foco a él?;
   - adjuntar una foto con la cámara o la galería.
5. **Recibo:** ¿se lee el código de seguimiento completo y se puede copiar?
6. **Consultar mi incidencia** con un código de prueba.
7. **Normas y Privacidad:** abrir y cerrar los desplegables.
8. **Comprobación de seguridad (Turnstile)**, solo si se activa (ver `turnstile.md`): ¿se puede
   superar con el lector, sin ver la pantalla?

## 4. Zoom y texto (P-03)

- Chrome Android: Ajustes → Accesibilidad → Zoom del texto al 200 %, y ampliar con dos dedos.
- Ordenador: zoom del navegador al 400 % con una ventana de 1280 px. No debe haber desplazamiento
  horizontal salvo en el mapa, ni texto cortado o solapado.

## 5. Resultado y seguimiento

Anotar fecha, dispositivo, versión del sistema y del lector, tarea, resultado y descripción del
fallo. No incluir datos personales. Los fallos se registran en `docs/pendientes.md` y se corrigen
con sus pruebas. La declaración de accesibilidad (`/accesibilidad/`) solo se cambia después de la
auditoría completa (P-09).
