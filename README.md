# Solana

Sitio web de Solara Field School: páginas estáticas en `site/` y un servidor de Cloudflare Workers en `server/` con cuentas, pagos y panel de administración.

## Carpetas

| Carpeta | Qué contiene |
| --- | --- |
| `site/` | El sitio: las páginas principales (portada, catálogo, blog, cuenta, campus, pago…) |
| `site/cursos/`, `site/courses/` | Una página por curso, en español y en inglés. Se generan con `npm.cmd run seo:build`: no se editan a mano |
| `site/css/` | Estilos: `solara.css` tiene la base y los colores de cada modo, y cada página tiene su `solara-….css` |
| `site/js/` | Código del navegador (`app.js`, `ui.js`, `data.js` con el catálogo, `a11y.js`…) |
| `site/admin/` | Panel de administración (modelo, vista y controlador) |
| `site/media/` | Fotos y videos de muestra |
| `server/` | Worker de Cloudflare: API, base de datos D1, archivos R2 y correo. Ver [`server/README.md`](server/README.md) |
| `tests/` | Pruebas del sitio (`e2e/`), del panel (`admin/`) y comparación de medidas de un diseño anterior (`visual/`) |
| `scripts/` | Comandos de ayuda: servir el sitio, generar las páginas de buscadores y preparar imágenes |
| `docs/marca/` | Manual de marca: [`manual-de-color.pdf`](docs/marca/manual-de-color.pdf), la paleta oficial de Solara (v2.0) con sus usos y contrastes |
| `docs/bitacora/` | Qué se hizo cada día |
| `cloudflare/` | Página de mantenimiento que hoy publica solarafieldschool.com (`wrangler.jsonc` de la raíz) |

## Instalar y ejecutar desde cero

Necesitas Git y [Node.js](https://nodejs.org) **22.19 o superior**, que ya trae npm. Los comandos son para PowerShell y se corren desde la carpeta principal del proyecto.

1. **Descarga el proyecto e instala lo que usa.**

   ```powershell
   git clone https://github.com/carlosRebolled/Solana.git
   cd Solana
   npm.cmd ci
   npx.cmd playwright install chromium
   ```

   - `npm.cmd ci` instala las versiones exactas del proyecto, también Wrangler (el programa de Cloudflare): no hace falta instalarlo aparte. Si npm avisa que `esbuild` y `workerd` tienen «install scripts», es normal y no hay que hacer nada.
   - El último comando descarga el navegador que usan las pruebas y `npm.cmd run seo:build`.

2. **Abre la demostración**, igual a la de GitHub Pages y sin base de datos.

   ```powershell
   npm.cmd run site
   ```

   Se ve en [http://127.0.0.1:8874](http://127.0.0.1:8874). Para apagarla, presiona `Ctrl + C`.

3. **Abre la versión completa**, con cuentas reales y una base de datos en tu computadora.

   ```powershell
   npm.cmd run server:migrate
   npm.cmd run server:seed
   Copy-Item server/.dev.vars.example server/.dev.vars
   npm.cmd run server:admin -- --email tu@correo.com --name "Tu nombre"
   npm.cmd run server:dev
   ```

   `server:admin` pide la contraseña de tu cuenta de administrador. El sitio se ve en [http://localhost:8787](http://localhost:8787) y el panel en [http://localhost:8787/admin](http://localhost:8787/admin). Qué hace cada comando está en [`server/README.md`](server/README.md) → «En tu computadora», y qué revisar si algo falla, en «Solución de problemas».

4. **Comprueba que todo funciona** con las pruebas de la sección siguiente.

## Pruebas

| Comando | Qué revisa |
| --- | --- |
| `npm.cmd run server:test` | Las reglas del servidor y la API completa, en una base nueva que se borra al terminar |
| `npm.cmd run test:admin` | Las vistas del panel y su versión de demostración |
| `npm.cmd run test:site` | Cada página en un navegador: errores, tamaños de pantalla, idiomas y botones. Tarda unos minutos |

Para correr solo algunas pruebas del sitio, agrega parte de su nombre: `npm.cmd run test:site -- -g "pie:"`.

`test:site` usa el puerto 8875 y `server:test` el 8790. Para usar otro, por ejemplo si trabajas con dos copias del proyecto a la vez:

```powershell
$env:SITE_TEST_PORT = '8876'; npm.cmd run test:site
$env:E2E_PORT = '8792'; npm.cmd run server:test
```

Si el puerto de `test:site` está ocupado, las pruebas se detienen y lo dicen: elige otro con `SITE_TEST_PORT`. Para revisar a propósito el sitio que ya está abierto ahí, agrega `$env:SITE_TEST_REUSE = '1'`.

`tests/visual/INFORME.md` y `npm.cmd run visual:geometry` son históricos (noviembre de 2026): comparan un diseño anterior y buscan páginas que ya no existen.

## Publicación

| Qué | Dónde se ve | Cómo se publica |
| --- | --- | --- |
| La demostración (`site/`) | GitHub Pages | Sola, con cada push a `main` (`.github/workflows/pages.yml`) |
| La página de mantenimiento (`cloudflare/private-site.js`) | [solarafieldschool.com](https://solarafieldschool.com) | `npx.cmd wrangler deploy`, que desde la carpeta principal usa el `wrangler.jsonc` de la raíz |
| La aplicación completa (`site/` y `server/`) | Todavía en ningún lado | `npm.cmd run server:deploy`, después de los pasos de [`server/README.md`](server/README.md) → «Publicar en producción» |

- Un push a `main` no abre el sitio en solarafieldschool.com: ese dominio muestra la página de mantenimiento, que responde «Fuera de línea» a todo. Para abrirlo, sigue el paso «Dominio» de esa misma sección.
- Escribe siempre `--config server/wrangler.jsonc` en los comandos de la aplicación. Sin eso, actúan sobre la página de mantenimiento.
- Con `--dry-run` al final se arma todo y se muestra qué subiría, sin publicar nada: `npm.cmd run server:deploy -- --dry-run`.
- Los dos despliegues a Cloudflare publican de verdad y usan la cuenta del dominio. No probados aquí: solo se comprobó su ensayo con `--dry-run`.

## Dónde editar el contenido

Con el servidor, casi todo se cambia en el panel `/admin`. Los archivos de `site/` tienen los textos fijos de las páginas y los datos de la demostración, que también son los que se cargan la primera vez en la base de datos.

El inglés es el idioma principal: el sitio, el campus y el panel abren en inglés, y el español se elige con un clic. Cada texto visible está en los dos idiomas; actualiza siempre los dos. En las páginas HTML el texto va en inglés, con sus dos versiones en `data-en` y `data-es`. En JavaScript van en pareja, `[español, inglés]` o `tr('español', 'inglés')`. El panel usa `tr()` de `site/admin/core/language.js`, y `npm.cmd run test:admin` avisa si un texto se quedó solo en español.

| Contenido | En el panel | En los archivos |
| --- | --- | --- |
| Cursos (título, nivel, descripción, lecciones) | Cursos y clases | `site/js/data.js`: `courses` (español) y `englishCourses` (inglés), con el mismo `id` |
| Precio y estado de venta | Cursos y clases (solo administración) | `site/js/data.js`: `sale` de cada curso, con `status` (`published` o `coming_soon`), `price`, `early_price` y `launch_date`, en USD |
| Videos de las lecciones | Cursos y clases → la clase | Solo los de muestra: `site/media/<id del curso>-<número de lección>.mp4`, por ejemplo `campo-1.mp4` |
| Fotos de cursos y escuelas | Imágenes, videos y logos | `site/media/<image>.jpg`, según el campo `image` del curso o la escuela |
| Escuelas | Escuelas y rutas | `site/js/data.js`: `schools`, con `id`, `topic`, título y descripción. El `topic` une cada curso con su escuela |
| Rutas de aprendizaje | Escuelas y rutas | `site/js/data.js`: `paths` |
| Ruta que presenta la portada | Ajustes del sitio → Portada | `site/js/data.js`: `path` de `salesPage`. Las cifras de `salesPage` (estudiantes, calificación y garantía) se guardan, pero hoy el sitio no las muestra |
| Promociones | Cupones, o precio Early Bird en el curso | `site/js/data.js`: `discountCodes`, solo para la demostración |
| Créditos y referidos | Ajustes del sitio → Créditos y referidos | `site/js/data.js`: `rewardRules` |
| Artículos del blog | Blog | `site/js/posts.js`: título, resumen y texto en `es` y `en`, tema, foto y curso relacionado |
| Temas del blog | — | `site/js/posts.js`: `topics`, y los botones `data-topic` de `site/blog.html` |
| Datos de contacto del pie | Ajustes del sitio → Contacto | `site/js/data.js`: `contactInfo`. Los correos por tema (ayuda, legal y privacidad) están en `mailboxes` |
| Preguntas frecuentes | — | `site/index.html`, sección `id="preguntas"` |
| Formulario «Escríbenos» y botón «Ayuda» | Los mensajes llegan a Mensajes | `site/js/feedback.js` (el formulario, también en la sección `id="escribenos"` de la portada) y `site/js/help-chat.js` (el botón) |
| Testimonios de ejemplo y enlaces del pie | — | `site/js/data.js`: `testimonials` y `footerColumns` |
| Condiciones de uso y privacidad | — | `site/js/legal.js`. Al cambiar el texto, cambia su fecha (`UPDATED`). Con una versión nueva de las condiciones, cambia también `VERSION` ahí y en `server/src/config/legal.js` |
| Colores y letras | — | `site/css/solara.css`: variables `--d-…` de cada modo (oscuro, claro, negro y café) |

Después de cambiar `site/js/data.js`, corre `npm.cmd run seo:build` (ver «Buscadores»).

Los archivos que pongas en `site/` quedan públicos al publicar. No guardes ahí videos de pago, borradores ni datos privados. Cloudflare rechaza archivos de más de 25 MiB en `site/`.

## Pagos

**PayPal está apagado a propósito: todavía no hay cuenta oficial y no se cobra nada.** El código ya está listo; qué falta para encenderlo está en [`server/README.md`](server/README.md) → «PayPal: qué falta para encenderlo».

- **En la demostración**, `site/pago.html` muestra el pedido completo y el botón «Simular pago aprobado». No se abre PayPal, y los datos del formulario no se envían ni se guardan.
- **Con el servidor**, el total se calcula con los precios de la base de datos, nunca con lo que envía el navegador, y el acceso se da solo cuando PayPal confirma el cobro.
- **Las claves** nunca van en `site/` ni en el código. En Cloudflare se guardan como secretos: `PAYPAL_CLIENT_ID`, `PAYPAL_SECRET` y `PAYPAL_WEBHOOK_ID`.
- **Antes de cobrar** hacen falta los precios definitivos y publicar las condiciones de compra, la política de privacidad y la de reembolsos (hoy `condiciones.html` y `privacidad.html` tienen puntos «Por confirmar»). Los videos de pago se suben desde el panel: los de `site/media/` son públicos.

## Cuentas

- **En la demostración**, el botón «Iniciar sesión» lleva a `site/login.html`. Cualquier correo y contraseña abre el campus (`site/campus.html`) con una cuenta de ejemplo; la contraseña no se guarda ni se envía. Con `admin@demo.solara` o `colaborador@demo.solara` se abre el panel de demostración. La cuenta y sus compras salen de `demoAccount` en `site/js/data.js`, y todo queda solo en ese navegador.
- **Con el servidor**, las cuentas son reales: registro, acceso, «¿Olvidaste tu contraseña?», inicio con Google, y un campus que guarda el progreso, los certificados, los créditos y los favoritos. Microsoft y Apple dicen «Próximamente» hasta tener sus claves.

Las tablas están en `server/migrations/`. `cloudflare/schema.sql` fue la primera propuesta y ya no se usa: no la apliques.

## Buscadores (SEO)

Cada curso tiene una página estática en español (`site/cursos/`) y otra en inglés (`site/courses/`), con dirección limpia y el contenido ya escrito en el HTML, por ejemplo `/cursos/campo` y `/courses/fieldwork-fundamentals`. Como están una carpeta más adentro, llevan `<base href="../">` para que sus enlaces apunten a la raíz del sitio. La dirección con parámetros `curso.html?curso=` sigue funcionando y apunta a la página estática con su enlace canónico; en Cloudflare, las direcciones viejas (`/curso-campo`, `/course-…`) redirigen a las nuevas.

Después de cambiar `site/js/data.js` o la plantilla `curso.html`, vuelve a generar las páginas y el sitemap:

```powershell
npm.cmd run seo:build
```

**Con el servidor**, esas páginas y el mapa del sitio se entregan con lo que hay en ese momento en la base de datos: título, descripción, precio, cursos y artículos nuevos. Ahí no hace falta correr el comando al cambiar algo en el panel (ver [`server/README.md`](server/README.md) → «Páginas para buscadores»).

El comando también genera `site/sitemap.xml`. Las páginas llevan título y descripción propios, enlace canónico, `hreflang` entre los dos idiomas, Open Graph y datos estructurados (`Course` y `BreadcrumbList`). `site/robots.txt` les pide a los buscadores que no entren a la API. El pago, el acceso, las clases, el campus y el panel no salen en los buscadores porque cada página lleva `noindex`. Una prueba avisa si alguna página generada quedó desactualizada respecto a su plantilla.

Los grabados verdes del sello del inicio de sesión salen de las fotos de Costa Rica con `node scripts/engrave-images.mjs todos`, o con el nombre de un lugar. Cada lugar tiene su dibujo en `scripts/grabados/`; el de Cartago es la imagen original y no se toca. Para reducir el peso de los grabados y del pie de página de `site/media/`, usa `node scripts/optimize-images.mjs` (no toca las fotos, para no quitarles nitidez). Las fotos que vienen con el sitio tienen copias en WebP (`site/media/480/`, `960/`, `1280/` y una del ancho de la original, `1400/` o `1920/`): el navegador baja la que alcanza para el tamaño en que se ve la foto. Si cambias una de esas fotos en la carpeta, o agregas otra a la lista de `site/js/photos.js`, vuelve a crearlas con `node scripts/photo-sizes.mjs`. Las que se cambian desde el panel no necesitan nada: el servidor entrega la nueva también en lugar de sus copias.
