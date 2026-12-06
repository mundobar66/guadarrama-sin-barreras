# Dominio propio: barreras.vecinosporguadarrama.es (GSB-106, GSB-110, GSB-114)

**Estado: ACTIVO y definitivo desde el 06/12/2026.** Verificado en GSB-115:

- **Web**: `https://barreras.vecinosporguadarrama.es/`.
- **Certificado**: Let's Encrypt, con renovación automática por GitHub. «Enforce HTTPS» está
  activado y HTTP redirige a HTTPS con un 301.
- **Configuración**:
  - variable del repositorio `GSB_BASE_PATH` = `/`;
  - dominio configurado en _Settings → Pages_;
  - el despliegue #18 y su verificación posterior, en verde contra el dominio.
- **Dependencias externas**:
  - DNS en SiteGround: CNAME `barreras` → `mundobar66.github.io`, y TXT de verificación;
  - `GSB_ORIGENES` y las URL de redirección de Supabase Auth, actualizados por Work (GSB-109).
- **Direcciones antiguas**: `https://mundobar66.github.io/guadarrama-sin-barreras/<ruta>`
  redirige con un 301 a la misma ruta del dominio institucional.

**No volver a ejecutar la activación.** Lo que sigue documenta cómo se hizo y cómo se deshace
(§7).

## 1. Situación de partida (antes de la activación)

| Elemento                         | Estado                                                                                                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Publicación                      | GitHub Pages desplegado con GitHub Actions (`deploy.yml`: `upload-pages-artifact` + `deploy-pages`)                                                        |
| Archivo `CNAME`                  | No existe. Con despliegue por Actions **no se usa**: el dominio se configura en _Settings → Pages_                                                         |
| Dominio personalizado en Pages   | Ninguno: `https://mundobar66.github.io/guadarrama-sin-barreras/` responde 200, sin redirección. La API de Pages no es accesible desde el entorno de Claude |
| Ruta base                        | `/guadarrama-sin-barreras` (`NEXT_PUBLIC_BASE_PATH`; `src/config/base-path.ts` ya admite `/` = raíz)                                                       |
| DNS de `vecinosporguadarrama.es` | **NO VERIFICADO**: la red del entorno de Claude no permite consultas DNS. Lo comprueba Work (paso A0)                                                      |

## 2. Cambios de esta PR (no alteran producción al fusionarse)

- **`deploy.yml`:** la ruta base sale de la variable del repositorio `GSB_BASE_PATH`.
  - Sin la variable, todo sigue exactamente igual (`/guadarrama-sin-barreras`).
  - Con `GSB_BASE_PATH` = `/`, la web se compila para la raíz del dominio propio.
- **CI:** un trabajo nuevo, «Dominio propio (ruta raíz, e2e + axe)», compila y ejecuta **toda**
  la batería e2e con la ruta raíz en cada cambio.
- **Pruebas e2e:** la ruta base se centraliza en `tests/e2e/fixtures.ts` (`RUTA_BASE`). Así sirven
  para las dos configuraciones y para verificar la web publicada en el dominio nuevo.
- **No se tocan:** Supabase, autenticación, formularios, privacidad ni funcionalidades.

### Pruebas (VERIFICADO en local)

| Configuración                         | Resultado                                                                           |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| Ruta actual (`npm run check`)         | Vitest 213/213; e2e 305 superadas, 41 omitidas                                      |
| Ruta raíz (`NEXT_PUBLIC_BASE_PATH=/`) | e2e 305 superadas, 41 omitidas (mapa, fichas, fotos, `/seguimiento/`, gestión, axe) |
| Compilación de producción en la raíz  | 0 referencias a `/guadarrama-sin-barreras/`; CSS, iconos y `404.html` en la raíz    |

Las fotografías usan URL absolutas de Supabase (`…supabase.co/storage/v1/object/public/…`) y las
teselas del mapa son de OpenStreetMap, así que el cambio de dominio no las afecta. El código privado
de `/seguimiento/` viaja en el cuerpo de un POST a Supabase, que no depende del dominio.

## 3. Dependencias fuera del repositorio (se cambian al activar, con autorización)

1. **CORS de las funciones del servidor.** `aprobar-foto` y `enviar-incidencia` solo aceptan los
   orígenes de `GSB_ORIGENES`. Por defecto es `https://mundobar66.github.io`.
   - Hay que **añadir** `https://barreras.vecinosporguadarrama.es` sin quitar el actual.
   - Si no se añade, desde el dominio nuevo **no se pueden aprobar fotos** en el panel; tampoco se
     podrán enviar incidencias cuando se abra la recepción.
2. **Supabase Auth → URL Configuration → Redirect URLs.** Hay que **añadir**
   `https://barreras.vecinosporguadarrama.es/gestion/activar/` sin quitar la actual.
   - Si no se añade, los enlaces de activación y recuperación vuelven a la URL antigua. Seguirían
     funcionando gracias a la redirección de GitHub, pero es mejor que sean directos.
   - La «Site URL» puede quedarse como está.

## 4. DNS en SiteGround (solo dos registros nuevos)

**No tocar** el dominio principal, ni los registros MX, SPF, DKIM, DMARC u otros de correo, ni
ningún registro existente.

**A0. Comprobación previa** (Work, solo lectura). En SiteGround, _Site Tools_ del dominio →
**Dominio → Zona DNS**:

- confirmar que la zona de `vecinosporguadarrama.es` se gestiona en SiteGround. Si los servidores
  de nombres son de otro proveedor, los registros se crean allí;
- comprobar que **no existe** ya un registro `barreras` (A, AAAA o CNAME);
- anotar si hay registros **CAA** en el dominio. Si los hay, deben permitir `letsencrypt.org`
  (lo necesita el certificado de GitHub). Si no hay ninguno, no hace falta hacer nada.

**A1. Verificación del dominio en GitHub** (recomendada, impide que otra cuenta lo use):

1. GitHub, en Chrome con «Versión para ordenador»: foto de perfil → **Settings → Pages → Add a
   domain** → `barreras.vecinosporguadarrama.es`.
2. GitHub muestra un registro TXT. Se crea en SiteGround tal cual:

| Tipo | Nombre (SiteGround añade el dominio)          | Valor                        |
| ---- | --------------------------------------------- | ---------------------------- |
| TXT  | `_github-pages-challenge-mundobar66.barreras` | el código que muestra GitHub |

3. Volver a GitHub y pulsar **Verify**. Puede tardar hasta 24 h en propagarse.

**A2. Registro del subdominio** (SiteGround → Zona DNS → **CNAME**):

| Tipo  | Nombre     | Resuelve a             | TTL               |
| ----- | ---------- | ---------------------- | ----------------- |
| CNAME | `barreras` | `mundobar66.github.io` | el predeterminado |

- El valor es `mundobar66.github.io`, **sin** `/guadarrama-sin-barreras` y sin `https://`.
- No uses registros A para el subdominio.
- Si SiteGround ofrece CDN o proxy para el registro, debe quedar **desactivado**: GitHub necesita
  ver el CNAME directo para emitir el certificado.

## 5. Procedimiento de activación (en este orden, con autorización)

1. **DNS:** A0, A1 y A2. Esperar a que `barreras.vecinosporguadarrama.es` resuelva, normalmente
   en minutos.
2. **Supabase (Work):** añadir el origen nuevo a `GSB_ORIGENES` (§3.1) y la URL de redirección
   nueva (§3.2), conservando las actuales.
3. **Fusionar esta PR** (con autorización). No cambia nada visible.
4. **Variable del repositorio:** _Settings → Secrets and variables → Actions → Variables → New
   repository variable_: `GSB_BASE_PATH` = `/`.
5. **GitHub Pages:** _Settings → Pages → Custom domain_ = `barreras.vecinosporguadarrama.es` →
   **Save**. Esperar a «DNS check successful».
6. **Desplegar:** _Actions → Desplegar en GitHub Pages → Run workflow_ (rama `main`). La
   verificación posterior se ejecuta sola contra el dominio nuevo.
7. **HTTPS:** cuando GitHub emita el certificado (de minutos a 24 h), marcar **Enforce HTTPS**.
8. **Comprobación:**
   - abrir `https://barreras.vecinosporguadarrama.es/`, `/seguimiento/` y `/gestion/`;
   - abrir `https://mundobar66.github.io/guadarrama-sin-barreras/privacidad/`: debe redirigir a
     `https://barreras.vecinosporguadarrama.es/privacidad/`;
   - aprobar una foto **solo si hay una pendiente real**. No se crean pruebas.

Entre los pasos 5 y 6 la web antigua redirige al dominio nuevo, pero ese despliegue todavía
espera la ruta antigua, así que puede verse sin estilos durante unos minutos. Para acortarlo, los
pasos 4, 5 y 6 se hacen seguidos.

## 6. HTTPS y dominio actual como acceso alternativo

- **HTTPS:** el certificado lo emite GitHub (Let's Encrypt) automáticamente. Requiere tres cosas:
  - que el CNAME apunte directamente a `mundobar66.github.io`;
  - que no haya un proxy delante;
  - que, si hay CAA, permitan `letsencrypt.org`.

  Hasta que esté emitido, «Enforce HTTPS» no se puede activar.

- **Dominio actual:** con el dominio personalizado configurado, GitHub **redirige (301)**
  automáticamente `mundobar66.github.io/guadarrama-sin-barreras/<ruta>` a
  `barreras.vecinosporguadarrama.es/<ruta>`, conservando la ruta y los parámetros.
  - Los enlaces antiguos, los recibos y los correos siguen funcionando.
  - GitHub Pages **no puede servir las dos direcciones a la vez** como sitios independientes: la
    antigua queda como acceso alternativo por redirección.

## 7. Marcha atrás

1. _Settings → Pages → Custom domain_: borrar y **Save**.
2. Borrar la variable `GSB_BASE_PATH`.
3. _Run workflow_ del despliegue.

La web vuelve a `mundobar66.github.io/guadarrama-sin-barreras/`.

Después hay que **borrar el CNAME `barreras` en SiteGround**. Un CNAME que apunta a GitHub Pages
sin dominio configurado se podría apropiar (_subdomain takeover_). La verificación A1 reduce ese
riesgo, pero no lo elimina.
