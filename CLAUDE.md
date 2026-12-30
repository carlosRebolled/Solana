# Solara Field School

- `site/`: sitio estático, publicado también en GitHub Pages en modo demostración. Las páginas principales van en la raíz de `site/`; las de cada curso, en `site/courses/` (inglés) y `site/es/courses/` (español), generadas con `npm.cmd run seo:build`; no se editan a mano; los estilos en `site/css/` y el código en `site/js/`.
- `server/`: Worker de Cloudflare con API, D1 y R2, que entrega `site/` con cuentas, pagos y panel `/admin`. Ver `server/README.md`.
- No hay Laravel: el esqueleto que había en la raíz se quitó porque el producto corre en Cloudflare Workers y GitHub Pages, que no ejecutan PHP.

## Entornos (una sola base de código)

- **`demo`:** GitHub Pages, sin servidor. Aviso «Versión de demostración».
  - Cuenta de estudiante de demostración.
  - Panel con «Administrador» y «Colaborador» de demostración, que usa `site/admin/models/demo/` con datos de ejemplo guardados en el navegador.
  - Nunca se conecta a datos reales. Si agregas una ruta a la API del panel, agrégala también en `models/demo/` (una prueba lo revisa).
- **`development`:** tu computadora, con `APP_ENV=development` en `server/.dev.vars`. Cuentas reales y base de datos local, sin cuenta de demostración.
- **`production`:** Cloudflare, con `APP_ENV: "production"`, que es el valor por defecto. Sin demostración ni pagos simulados.

El comportamiento por entorno se decide solo en `server/src/config/environment.js` (servidor) y `site/js/environment.js` (sitio). No dupliques código por entorno: agrega una opción a esos archivos. Detalle en `server/README.md` → «Entornos».

## Arquitectura del servidor (MVC)

Respeta las capas de `server/src/` descritas en `server/README.md` → «Arquitectura»:

- **Rutas.** `routes.js` solo conecta rutas con controladores.
- **Controladores.** Son delgados: permiso, validación, servicio o modelo, registro de cambios y respuesta.
- **Validación.** Va en `requests/`.
- **Permisos.** Van en `policies/`, y siempre se revisan en el servidor.
- **Reglas.** Las que cruzan tablas o dependen del estado van en `services/`. Usa `DB.batch` cuando varios cambios deben ser atómicos.
- **SQL.** Va solo en `models/`.
- **Sin sobreingeniería.** No crees capas ni servicios para un CRUD simple; un controlador puede llamar directo al modelo.

## Panel de administración (MVC en el navegador, `site/admin/`)

- **Modelo.** `models/` tiene las llamadas a la API.
- **Vista.** `views/` tiene funciones puras que devuelven HTML y escapan todo texto con `esc`.
- **Controlador.** `controllers/` une modelo y vista y maneja los eventos.
- **Arranque.** `app.js` hace las rutas y el acceso. Cada sección se carga al abrirla: su línea en `SECTIONS` lleva `open: () => import('./controllers/x.js')`, sin importarla arriba.
- **Ventanas.** `dialog()` abre una ventana y `sheet()` pone un formulario encima sin perder lo escrito en la de abajo (`core/ui.js`).
- **Ordenar arrastrando.** `bindDragOrder` de `core/drag-order.js` sirve para cualquier lista, junto con sus flechas para el teclado.
- **Descargas.** Una lista nueva declara sus columnas en `site/js/export-columns.js` y usa `downloadMenu` de `core/html.js`: así tiene CSV y Excel.
- **Borradores.** `keepDraft(form, { name })` de `core/drafts.js` guarda en el navegador lo escrito en un formulario largo, por cuenta y hasta tres por formulario. Se borra al guardar, al salir sin guardar, al cerrar la sesión (también desde el campus, `site/js/admin-drafts.js`) o a los 14 días.
- **Botones que esperan.** Toda acción que llama al servidor usa `busy` o `atWork` de `core/ui.js`. En el sitio y el campus, `working` de `site/js/feel.js`.
- **Fechas.** `scheduleFields` y `postmark` de `views/schedule.js` sirven para todo lo que se programa.
- **Lo que está vacío.** Usa `emptyArt` de `core/html.js`, con el sello grabado de su sección (`core/stamp.js`).
- **Pruebas.** Cada vista nueva lleva su prueba en `tests/admin/` (`npm.cmd run test:admin`).

## Ramas

- **`development`:** aquí se trabaja y se prueba en local (con la base de datos local de `server/.dev.vars`).
- **`main`:** solo recibe lo ya probado, uniendo `development` (con una solicitud de cambios). Cada push a `main` publica `site/` en GitHub Pages.

## Reglas de trabajo

- **Pruebas.** Cada cambio del servidor lleva su prueba en `server/tests/unit/`. Antes de dar algo por terminado, corre `npm.cmd run server:test` (entorno aislado), `npm.cmd run test:admin`, `npm.cmd run test:site:esencial` y las pruebas de `tests/e2e/` de lo que cambiaste. Todas juntas (`npm.cmd run test:site`, o «Pruebas completas» en GitHub), antes de publicar en Cloudflare o tras un cambio grande. Una prueba nueva lleva `{ tag: '@esencial' }` solo si revisa algo sin lo que el sitio no sirve.
- **Nada externo sin pedirlo.** No hagas commit, push ni deploy a Cloudflare sin que se pida.
- **Sin secretos en `site/`.** Nunca van contraseñas ni claves de PayPal; los secretos van con `wrangler secret put`.
- **Dominio.** solarafieldschool.com está en la cuenta de Cloudflare de Jeancarlo.
- **Direcciones en inglés.** Las páginas, secciones (`#courses`, `#/organizations`) y filtros van en inglés en la barra. Las equivalencias están en `site/js/addresses.js`: el código usa el nombre de siempre y se pasa con `campusAddress`, `adminAddress` o `listUrl`. Una sección o filtro nuevo se agrega ahí. Los enlaces de antes, en español, siguen sirviendo: no quites esa tabla ni las páginas que desvían (`scripts/old-addresses.mjs`).
- **Colores.** Los de la marca están en `docs/marca/manual-de-color.pdf` (paleta, combinaciones y contrastes).
- **Dibujos.** La portada, Organizaciones y el pie comparten estilo (papel recortado). Un dibujo nuevo usa `site/js/arte-solara.js` y sigue `docs/marca/estilo-de-dibujos.md`.
- **Idioma.** El inglés es el principal en el sitio, el campus y el panel; el español es opcional y se elige con las banderas junto a «Configuración» (se puede apagar en el sitio con `OFFER_SPANISH`, en `site/js/environment.js`). Todo texto para personas va en los dos, claro y sin jerga: `tr('español', 'inglés')` en JavaScript, `data-es` y `data-en` en HTML. Los comentarios, la documentación y los nombres de las pruebas van en español.
