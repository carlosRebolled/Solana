# Solana

Sitio web de Solara Field School: páginas estáticas en `site/` y un servidor de Cloudflare Workers en `server/` con cuentas, pagos y panel de administración.

## Carpetas

| Carpeta | Qué contiene |
| --- | --- |
| `site/` | El sitio: las páginas principales (portada, catálogo, blog, cuenta, campus, pago…) |
| `site/cursos/`, `site/courses/` | Una página por curso, en español y en inglés. Se generan con `npm.cmd run seo:build`: no se editan a mano |
| `site/css/` | Estilos (`styles.css`, `ui.css`, `theme.css` del modo oscuro, `a11y.css` de accesibilidad…) |
| `site/js/` | Código del navegador (`app.js`, `ui.js`, `data.js` con el catálogo, `a11y.js`…) |
| `site/admin/` | Panel de administración (modelo, vista y controlador) |
| `site/media/` | Fotos y videos |
| `server/` | Worker de Cloudflare: API, base de datos D1, archivos R2 y correo. Ver `server/README.md` |
| `tests/` | Pruebas del sitio (`e2e/`), del panel (`admin/`) y visuales (`visual/`) |
| `scripts/` | Comandos de ayuda: servir el sitio, generar las páginas de buscadores y optimizar fotos |
| `docs/marca/` | Manual de marca: [`manual-de-color.pdf`](docs/marca/manual-de-color.pdf), la paleta oficial de Solara (v2.0) con sus usos y contrastes |
| `cloudflare/` | Worker de mantenimiento que hoy publica solarafieldschool.com (`wrangler.jsonc` de la raíz) |

## Desarrollo local

Requisito: Node.js 22.12 o superior con npm.

```powershell
npm.cmd ci
npm.cmd run site
```

Abre [http://127.0.0.1:8874](http://127.0.0.1:8874): es la versión de demostración, igual a la de GitHub Pages. Para la versión con cuentas reales y base de datos local, sigue `server/README.md` (`npm.cmd run server:dev`, en el puerto 8787).

## Publicación en Cloudflare

La vitrina pública de [solarafieldschool.com](https://solarafieldschool.com) vive en `site/`. Edita `index.html` para cambiar la presentación, `css/styles.css` para el diseño y `js/app.js` para actualizar el catálogo y el temario. Las fotos y los clips están en `site/media/`.

Cada ficha utiliza la plantilla `site/curso.html` y el identificador del curso en la URL, por ejemplo `/curso.html?curso=campo`. En `site/js/data.js`, actualiza `courses` y su entrada en `englishCourses` para cambiar la descripción, los objetivos y las lecciones. Los videos siguen el nombre `<identificador>-<número de lección>.mp4`.

Para probar la vitrina en local, ejecuta `npm.cmd run site` y abre `http://127.0.0.1:8874`.

La navegación pública incluye `catalogo.html` (búsqueda y filtros), `escuelas.html` (directorio y fichas con `?area=`), `curso.html?curso=` y `precios.html` (precios de muestra). La lista `schools` de `site/js/data.js` organiza los cursos por área (cada escuela tiene un `topic`), y `paths` define las rutas de aprendizaje (`ruta.html?ruta=`).

El catálogo, los precios y el carrito son de demostración. Los clips están disponibles públicamente y el progreso se conserva en el navegador. Para vender cursos reales hará falta integrar un proveedor de pagos y alojar los videos de pago con acceso controlado.

Para publicar resultados reales, edita `metrics` en `site/js/app.js` con los totales verificados y su periodo de medición en ambos idiomas. Un valor `null` se muestra como «Por publicar». El encabezado de contacto de `site/index.html` puede actualizarse cuando esté definido el canal oficial.

Cloudflare Workers se despliega desde la rama `main` con `npx wrangler deploy`. Mientras la publicación esté pausada, `wrangler.jsonc` despliega `cloudflare/private-site.js` y deja fuera la carpeta `site/`. Para reabrir el sitio, se puede revertir el commit que activó la pausa.

## Dónde editar el contenido

Todo lo publicado vive en `site/`. Cada texto visible tiene su versión en inglés junto a la española (atributo `data-en` en HTML o la pareja `es`/`en` en JavaScript); actualiza siempre las dos.

| Contenido | Archivo | Qué cambiar |
| --- | --- | --- |
| Cursos (título, nivel, descripción, lecciones) | `site/js/data.js` | `courses` (español) y `englishCourses` (inglés), con el mismo `id` |
| Videos de las lecciones | `site/media/` | `<id del curso>-<número de lección>.mp4`, por ejemplo `campo-1.mp4` |
| Fotos de cursos y escuelas | `site/media/` | `<image>.jpg`, según el campo `image` del curso o la escuela |
| Precios | `site/js/data.js` | `price` de cada curso (USD). Con servidor, el precio se cambia en el panel (solo el administrador) |
| Escuelas | `site/js/data.js` | `schools`: `id`, `topic`, título y descripción en ambos idiomas |
| Rutas, planes, testimonios de ejemplo, footer | `site/js/data.js` | `paths`, `plans`, `testimonials`, `events`, `footerColumns` |
| Campaña promocional | `site/js/data.js` | `promotion`: déjala con `active: false` mientras no haya campaña real |
| Seis áreas temáticas | `site/index.html` y `site/catalogo.html` | `<select id="catalog-topic">`; el `value` debe coincidir con el `topic` de cada curso |
| Temas de la portada («Explora por tema») | `site/index.html` | Botones `data-topic` (usan el `id` de un curso) |
| Artículos del blog | Panel `/admin` → Blog (con servidor) · `site/js/posts.js` (demostración) | Título, resumen y texto en `es` y `en`, tema, foto y curso relacionado |
| Resultados | `site/js/app.js` | `metrics`: solo totales verificados y su periodo; `null` muestra «Por publicar» |
| Contacto | `site/index.html` | Sección `id="contacto"`; actualiza también la respuesta de contacto en `site/js/help-chat.js` |
| Burbuja de ayuda | `site/js/help-chat.js` | `questions`: pregunta, respuesta y enlace opcional en ambos idiomas |
| Programas, público y sobre nosotros | `site/index.html` | Secciones `id="programas"`, `id="publico"` y la sección «Sobre nosotros» |
| Diseño | `site/css/styles.css` | Colores de marca en las variables de `:root` |

Los nuevos archivos que pongas en `site/` quedan públicos al publicar. No guardes ahí videos de pago, borradores ni datos privados. Cloudflare rechaza archivos de más de 25 MiB en `site/`.

Para publicar, sube los cambios a `main`. Cloudflare despliega automáticamente y el cambio aparece en solarafieldschool.com cuando termine el despliegue (revisa su estado en el panel de Workers).

## Pruebas del sitio público

El diseño de las páginas públicas usa `site/css/ui.css` y los módulos de `site/js/` (`ui.js`, `catalog.js`, `course.js`…). Para revisarlo en local:

```powershell
npm.cmd run site
```

Las pruebas de Playwright abren cada página y comprueban errores, resoluciones y componentes interactivos:

```powershell
npm.cmd run test:site
```

El informe del rediseño y la comparación de medidas están en `tests/visual/INFORME.md`.

## Pagos

El carrito lleva a `site/pago.html`, donde la persona revisa el pedido, escribe sus datos, acepta las condiciones y elige PayPal. Por ahora es una **vista previa**: `payments.paypal.enabled` vale `false` en `site/js/data.js`, así que no se abre PayPal, no se cobra nada y los datos del formulario no se envían ni se guardan.

Para cobrar de verdad hace falta:

1. Una cuenta de PayPal Business y una app creada en el panel de desarrolladores de PayPal, primero en modo *sandbox*.
2. El Client ID público en `payments.paypal.clientId`. La clave secreta nunca va en `site/`: se guarda en Cloudflare con `wrangler secret put PAYPAL_CLIENT_SECRET`.
3. Un Worker que cree y capture la orden en el servidor con el precio de `site/js/data.js`. El total que envía el navegador no se debe tomar como válido.
4. Precios definitivos, las condiciones de compra, la política de privacidad y de reembolsos publicadas, y los videos de pago con acceso controlado. Hoy los videos de `site/media/` son públicos.

## Cuentas

El botón «Iniciar sesión» de la esquina superior derecha lleva a `site/login.html`. Las cuentas todavía no están activas: el formulario con correo y contraseña solo valida los campos y no guarda ni envía la contraseña. El botón «Entrar con la cuenta de demostración» abre `site/mi-cuenta.html`, el panel de un cliente que ya compró cursos, con:

- resumen: cursos activos, clases completadas, progreso general, tiempo de video visto y total pagado;
- «Continúa donde lo dejaste», con un enlace a la siguiente clase;
- tabla de cursos con su progreso y estado, y cursos guardados;
- rutas en las que avanza, historial de pagos, certificados de finalización y perfil.

La cuenta y sus pagos vienen de `demoAccount` en `site/js/data.js` y se muestran con la etiqueta «Demostración». El progreso de las clases es el real de este navegador. La sesión de demostración solo guarda una marca en `localStorage` (`solara-demo-session`).

Para las cuentas reales, `cloudflare/schema.sql` propone las tablas para Cloudflare D1: usuarios, sesiones, organizaciones, cursos, clases, pedidos, pagos, accesos, progreso, certificados, becas y cursos guardados. Al final del archivo se indica de qué tablas sale cada estadística del panel. Hará falta además un Worker que gestione el registro, el inicio de sesión con contraseñas cifradas y las cookies de sesión.

## Buscadores (SEO)

Cada curso tiene una página estática en español (`site/cursos/`) y otra en inglés (`site/courses/`), con dirección limpia y el contenido ya escrito en el HTML, por ejemplo `/cursos/gestion-riesgos` y `/courses/outdoor-risk-management-for-schools-camps-and-youth-programs`. Como están una carpeta más adentro, llevan `<base href="../">` para que sus enlaces apunten a la raíz del sitio. La dirección con parámetros `curso.html?curso=` sigue funcionando y apunta a la página estática con su enlace canónico; en Cloudflare, las direcciones viejas (`/curso-campo`, `/course-…`) redirigen a las nuevas.

Después de cambiar `site/js/data.js` o las plantillas `curso.html`, `escuelas.html` o `ruta.html`, vuelve a generar las páginas y el sitemap:

```powershell
npm.cmd run seo:build
```

El comando también genera `site/sitemap.xml`. Las páginas llevan título y descripción propios, enlace canónico, `hreflang` entre los dos idiomas, Open Graph y datos estructurados (`Course`, `ItemList` y `BreadcrumbList`). `site/robots.txt` excluye el pago, el acceso y el panel de la cuenta. Una prueba avisa si alguna página generada quedó desactualizada respecto a su plantilla.

Para reducir el peso de las fotos de `site/media/`, usa `node scripts/optimize-images.mjs`.
