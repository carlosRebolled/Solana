# Solana

Sitio web de Solara Field School: páginas estáticas en `site/` y un servidor de Cloudflare Workers en `server/` con cuentas, pagos y panel de administración.

## Carpetas

| Carpeta | Qué contiene |
| --- | --- |
| `site/` | El sitio: las páginas principales (portada, catálogo, blog, cuenta, campus, pago…) |
| `site/courses/`, `site/es/courses/` | Una página por curso, en inglés y en español. Se generan con `npm.cmd run seo:build`: no se editan a mano |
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
| `npm.cmd run test:site:esencial` | Lo que no puede fallar del sitio (180 pruebas). Es lo que revisa GitHub antes de publicar |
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

- Al publicar, en GitHub Pages o en Cloudflare, `scripts/version-assets.mjs` pone la versión a cada archivo y anuncia en el campus y el panel los módulos que van a hacer falta, para que lleguen juntos. También quita los comentarios del código de la copia publicada (en el repositorio siguen): eran una cuarta parte de lo que bajaba cada página.
- En `js/theme-init.js` queda escrita la versión publicada. Si el navegador todavía tiene guardada una página de la publicación anterior, se recarga sola una vez.
- Un push a `main` no abre el sitio en solarafieldschool.com: ese dominio muestra la página de mantenimiento, que responde «Fuera de línea» a todo. Para abrirlo, sigue el paso «Dominio» de esa misma sección.
- Escribe siempre `--config server/wrangler.jsonc` en los comandos de la aplicación. Sin eso, actúan sobre la página de mantenimiento.
- Con `--dry-run` al final se arma todo y se muestra qué subiría, sin publicar nada: `npm.cmd run server:deploy -- --dry-run`.
- Los dos despliegues a Cloudflare publican de verdad y usan la cuenta del dominio. No probados aquí: solo se comprobó su ensayo con `--dry-run`.

## Dónde editar el contenido

Con el servidor, casi todo se cambia en el panel `/admin`. Los archivos de `site/` tienen los textos fijos de las páginas y los datos de la demostración, que también son los que se cargan la primera vez en la base de datos.

El inglés es el idioma principal: el sitio, el campus y el panel abren en inglés, y el español se elige con las banderas junto a «Configuración» (en el panel, con los botones de idioma). `OFFER_SPANISH`, en `site/js/environment.js`, apaga esa opción en el sitio y el campus. Cada texto visible está en los dos idiomas; actualiza siempre los dos. En las páginas HTML el texto va en inglés, con sus dos versiones en `data-en` y `data-es`. En JavaScript van en pareja, `[español, inglés]` o `tr('español', 'inglés')`. El panel usa `tr()` de `site/admin/core/language.js`, y `npm.cmd run test:admin` avisa si un texto se quedó solo en español.

| Contenido | En el panel | En los archivos |
| --- | --- | --- |
| Cursos (título, nivel, descripción, lecciones) | Cursos y clases | `site/js/data.js`: `courses` (español) y `englishCourses` (inglés), con el mismo `id` |
| Precio y estado de venta | Cursos y clases (solo administración) | `site/js/data.js`: `sale` de cada curso, con `status` (`published` o `coming_soon`), `price`, `early_price` y `launch_date`, en USD |
| Subtítulos, idioma del video y preguntas de práctica | Cursos y clases → la clase. Cada ventana guarda al momento | Las preguntas de ejemplo: `site/js/demo-learning.js` |
| Tareas de un curso (quizzes, cuestionarios, trabajos y actividades de campo) | Cursos y clases → el curso → Tareas | Las de ejemplo: `site/js/demo-coursework.js` |
| Videos de las lecciones | Cursos y clases → la clase | Solo los de muestra: `site/media/<id del curso>-<número de lección>.mp4`, por ejemplo `campo-1.mp4` |
| Fotos de cursos y escuelas | Imágenes, videos y logos | `site/media/<image>.jpg`, según el campo `image` del curso o la escuela |
| Escuelas | Escuelas y rutas | `site/js/data.js`: `schools`, con `id`, `topic`, título y descripción. El `topic` une cada curso con su escuela |
| Rutas de aprendizaje | Escuelas y rutas | `site/js/data.js`: `paths` |
| Ruta que presenta la portada | Ajustes del sitio → Portada | `site/js/data.js`: `path` de `salesPage`. Las cifras de `salesPage` (estudiantes, calificación y garantía) se guardan, pero hoy el sitio no las muestra |
| Promociones | Cupones, o precio Early Bird en el curso | `site/js/data.js`: `discountCodes`, solo para la demostración |
| Créditos y referidos | Ajustes del sitio → Créditos y referidos | `site/js/data.js`: `rewardRules` |
| Artículos del blog | Blog. Un renglón que empieza con `- [ ] ` es un punto que quien lee puede marcar; las marcas se quedan en su navegador | `site/js/posts.js`: título, resumen y texto en `es` y `en`, tema, foto y curso relacionado |
| Temas del blog | — | `site/js/posts.js`: `topics`, y los botones `data-topic` de `site/blog.html` |
| Datos de contacto del pie | Ajustes del sitio → Contacto | `site/js/data.js`: `contactInfo`. Los correos por tema (ayuda, legal y privacidad) están en `mailboxes` |
| Preguntas frecuentes | Textos del sitio → Preguntas | Las originales: `site/js/home-content.js`, y el mismo texto en `site/index.html`, sección `id="preguntas"` (una prueba los compara) |
| Formulario de Organizaciones | Los mensajes llegan a Mensajes, filtro «Organizaciones» | `site/js/org-form.js` |
| Formulario «Escríbenos» y botón «Ayuda» | Los mensajes llegan a Mensajes | `site/js/feedback.js` (el formulario, también en la sección `id="escribenos"` de la portada) y `site/js/help-chat.js` (el botón) |
| Testimonios de la portada | Textos del sitio → Testimonios. Las opiniones reales se publican en Mensajes → Opiniones de cursos; con una publicada, los de ejemplo dejan de salir | Los de ejemplo: `site/js/home-content.js` |
| Enlaces del pie | — | `site/js/data.js`: `footerColumns` |
| Condiciones de uso y privacidad | — | `site/js/legal.js`. Al cambiar el texto, cambia su fecha (`UPDATED`). Con una versión nueva de las condiciones, cambia también `VERSION` ahí y en `server/src/config/legal.js` |
| Colores y letras | — | `site/css/solara.css`: variables `--d-…` de cada modo (oscuro, claro, negro y café) |

Después de cambiar `site/js/data.js`, corre `npm.cmd run seo:build` (ver «Buscadores»).

Los archivos que pongas en `site/` quedan públicos al publicar. No guardes ahí videos de pago, borradores ni datos privados. Cloudflare rechaza archivos de más de 25 MiB en `site/`.

## Cómo están hechos el sitio y el campus

**Reglas compartidas.** Lo que deben decidir igual el servidor y el navegador está una sola vez en `site/js/`, sin tocar la página: `call-rules.js` (llamadas), `coursework-rules.js` (tareas), `schedule-rules.js` (avisos programados) y `school-time.js` (el día y la hora de Costa Rica). Si una animación debe quedarse quieta lo dice `calm()` de `motion.js`, que mira el sistema y «Detener animaciones».

**Ficha del curso** (`site/js/course.js`). Tiene tres estados. Disponible: duración e idioma de las clases. Preventa: matasellos con la fecha y «Agregar a mi calendario», que baja un `.ics` hecho en el navegador. Próximamente: fecha estimada, la práctica con el lugar de su foto y el artículo del blog de ese curso, si hay alguno.

**Láminas y fotos.** `site/js/landscapes.js` es la única lista de los seis paisajes, y `site/js/stamp-places.js`, la de los sellos grabados. Foto y lámina van en pareja: si en el panel se cambia una, hay que cambiar la otra o dejan de calzar en la práctica.

**Catálogo** (`site/js/catalog.js` y `catalog-guide.js`). El sendero sale de la primera ruta con dos cursos o más, o de la ruta elegida. La cabecera de una escuela sale al filtrar por ella. Si no tiene cursos, ofrece artículos del blog.

**Inicio del campus** (`site/js/campus.js`, `homeView`). Tiene tres estados: sin cursos, estudiando y todo terminado. `campus-home.js` decide en qué columna va cada caja para que las dos terminen parejas; si una cambia mucho de alto, se ajusta su número en `HEIGHT`. `campus-trail.js` dibuja las rutas empezadas y dice qué curso sigue.

**Buscador del campus** (`site/js/campus-search.js`). Las secciones salen del menú lateral. Para que una se encuentre con otras palabras, se agregan en `SECTIONS`, en los dos idiomas.

**Portada, catálogo, cursos, pago, inicio de sesión y campus en el celular.** Con 640 px de ancho o menos tienen su propio diseño, como el de una aplicación: una columna, fotos pequeñas, barra de abajo y menú a pantalla completa. De 641 px en adelante, y al imprimir, no cambia nada.

- **Hojas de estilo.** Se cargan al final de la página con `media="screen and (max-width: 640px)"`. `celular-campus.css` tiene lo que todo comparte (medidas, barras, menú, buscador, ventanas), Inicio y Notificaciones. Las demás van por zona: `-cursos`, `-logros`, `-agenda`, `-chat`, `-cuenta`, `-aula`. En el sitio, `celular-sitio.css` tiene lo común (medidas, encabezado, menú, buscador, configuración, pie, ayuda, ventanas y botones), y cada página su hoja: `-portada`, `-catalogo`, `-curso`, `-pago` y `-login`. Un cambio que sea solo del celular va ahí, no en las hojas de siempre.
- **Cómo se escriben.** Cada selector lleva el id de su zona (`#campus-main`, `#campus-side`…) para ganarle a las hojas de siempre. Los márgenes van en px y la letra en rem: así la letra agrandada no se come el ancho.
- **Marcado.** Lo que existe solo en el celular lleva la clase `solo-celular`, y lo que ahí sobra, `solo-amplio`.
- **Frases cortas.** Una frase larga de la portada puede llevar al lado su versión corta para el celular, con `data-short`. En «Textos del sitio» sale con el aviso «Solo en el celular». Si en el panel se cambia la larga y no la corta, en el celular se ve la larga.
- **`campus-celular.js`** maneja la barra de arriba (volver, y el título al bajar) y el menú. Al girar el teléfono solo se vuelve a dibujar Inicio; las demás secciones se acomodan con CSS para no perder lo que se está escribiendo.
- **`celular-sitio.js`** hace lo mismo en el sitio: deja el encabezado en una fila al bajar y conecta las filas del menú que solo existen en el celular. Las demás páginas (blog, organizaciones, legales, certificado) no lo cargan y siguen como siempre.
- **Ventanas.** Todo `<dialog>` del campus y de esas páginas sale en el celular como una hoja que sube desde abajo.
- **Teclado del celular** (`phone-keyboard.js`). Al abrirse tapa media pantalla sin que la página lo sepa. Mientras se escribe, `<html>` lleva `data-keyboard` y las medidas `--keyboard` (lo que tapa abajo) y `--seen` (lo que queda a la vista). La barra de abajo se esconde, las ventanas suben encima del teclado y lo que se pega abajo vuelve a su lugar. Una barra nueva pegada abajo usa `position: var(--m-stick)`; un campo nuevo lleva su `type` y su `enterkeyhint`.
- **Pruebas.** `tests/e2e/celular.spec.mjs` (portada y campus) y `tests/e2e/celular-sitio.spec.mjs`.

**Aula** (`#curso/<id>/<clase>`). El video va a la izquierda y, al lado, un panel con tres pestañas: Clases (el temario como sendero, con las tareas en su lugar y el certificado al final), Tareas y Notas. En el celular esas pestañas son la barra de abajo.

- **Notas.** «Anotar» o la tecla `B` detienen el video, guardan la nota en ese minuto y lo siguen. Cada nota es un punto en la barra del video, se corrige con el lápiz y se puede preguntar por ella al equipo.
- **Solo el video y mis notas.** Un botón junto a pantalla completa, o la tecla `T`. Se recuerda en las preferencias de la cuenta.
- **Al terminar.** La clase cierra con una tarjeta dentro del video. Al completar el curso sale una sola ventana con el certificado, los sellos nuevos, las tareas que faltan y el curso que sigue.
- **Archivos.** `campus-aula.js` tiene las piezas del aula y `campus-finish.js`, el cierre de una clase y de un curso. Todos sus estilos están en `campus-aula.css`, que va después de `campus-calendario.css` y también fija el lugar de los avisos del campus.
- **Avisos** (`toasts.js`). En el aula y en el celular salen de uno en uno: los que no urgen hacen fila (`data-max="1"`) y `quietToasts` los guarda mientras hay una ventana importante. Lo que avisa solo (créditos, logros, bandeja) sale de uno en uno en todo el campus. Mientras se ve «sin conexión» o «tu sesión venció», `--campus-sync-h` guarda su alto para que nada quede encima.
- **Chat.** Dentro de una clase su botón va en la barra de arriba, junto a la campana. En las demás secciones flota en la esquina.

**Tareas del campus** (`#tareas`, `#tareas/<curso>/<tipo>` y `#tarea/<id>`). La lista las agrupa en Por hacer, Devueltas, En revisión y Calificadas. También salen en «Mis cursos», en el temario del aula, en «Tus pendientes» del inicio, en el calendario y en el buscador. Todo se guarda solo: sin conexión o con la sesión vencida queda en el navegador y pasa a la cuenta después.

- `campus-assignments.js`: la lista, la página de una tarea y las piezas que aparecen en otras partes.
- `campus-quiz.js`: quiz y cuestionario, una pregunta por pantalla. `campus-written.js`: la hoja para escribir, los archivos y el comprobante.
- `campus-work-kit.js`: iconos, fechas y nombres que comparten. Los datos y el guardado están en `coursework.js`.

**Calendario del campus** (`#calendario` y `#calendario/AAAA-MM-DD`). Cada estudiante agrega notas, eventos y pendientes: un clic en el día, el título y Enter. Se repiten, se cambian, se mueven (arrastrando o con Mayús + flechas) y se deshacen con Ctrl + Z. Junto a ellos salen las tareas, las llamadas, las aperturas de cursos, los avisos con fecha, el plan de estudio y los días en que se estudió.

- `planner-rules.js`: qué es una anotación válida, cómo se repite y cómo se cambia un día o los que siguen. No toca la página.
- `campus-planner.js`: guarda y deshace. `campus-planner-form.js`: la ventana para escribir, que en el teléfono sube desde abajo.
- `campus-calendar-views.js`: tipos, iconos y colores. `campus-calendar.js`: une las fechas, dibuja mes, semana y lista, y exporta el `.ics`.
- Otra parte del campus agrega fechas con `addDates('nombre', () => [...])` de `campus-dates.js`. En una llamada, «Entrar» sale solo si su enlace empieza con `https://` y no ha terminado.

**Mis salidas** (`#salidas` y `#salidas/<id>`). Registro de salidas de campo. Cada una es una doble página de cuaderno: fecha, horas, lugar escrito a mano, clima, lo observado, medidas, ideas y una pregunta para la próxima visita. Se guarda mientras se escribe y no usa fotos ni ubicación. Sale también en el calendario y en el buscador.

- **PDF e impresión.** Cada salida usa la hoja de campo de la escuela. El «Registro de campo» junta las salidas elegidas en un solo documento y dice que Solara no lo verificó.
- **Archivos.** `outing-rules.js` tiene las cuentas, `campus-outings-store.js` guarda, `campus-outings.js` es la pantalla y `outing-sheet.js`, el PDF. Estilos en `campus-cuaderno.css`.

**Mis notas** (`#notas`, `site/js/campus-notes.js`). El cuaderno de cada curso se abre en dos hojas: lo escrito y las marcas de los videos. Los cuadernos en blanco esperan en una lista. Las notas del calendario se ven aquí con un enlace a su día; no se copian. Todo se baja en PDF, completo o por curso, y en `.txt`.

**Hoja de campo** (`site/js/field-sheet.js`). Está en Materiales y, con `article-sheet.js`, al final de los dos artículos del blog que la explican.

**Letra agrandada en el campus.** Los cortes por ancho de pantalla no crecen con la letra. Por eso seis secciones miden sus columnas con el contenedor `seccion` (final de `solara-campus.css`).

## Pagos

**PayPal está apagado a propósito: todavía no hay cuenta oficial y no se cobra nada.** El código ya está listo; qué falta para encenderlo está en [`server/README.md`](server/README.md) → «PayPal: qué falta para encenderlo».

- **En la demostración**, `site/checkout.html` muestra el pedido completo y una tarjeta de ejemplo en la que no se puede escribir, con el botón «Simular el pago». No se abre PayPal ni se envía nada.
- **Con los pagos apagados**, la página de pago guarda el carrito y ofrece «Avísame cuando pueda matricularme»; esas personas aparecen en el panel → Interesados. Al poner las claves de PayPal vuelve sola la página completa (`site/js/checkout-stages.js`).
- **Con el servidor**, el total se calcula con los precios de la base de datos, nunca con lo que envía el navegador, y el acceso se da solo cuando PayPal confirma el cobro.
- **Las claves** nunca van en `site/` ni en el código. En Cloudflare se guardan como secretos: `PAYPAL_CLIENT_ID`, `PAYPAL_SECRET` y `PAYPAL_WEBHOOK_ID`.
- **Antes de cobrar** hacen falta los precios definitivos y publicar las condiciones de compra, la política de privacidad y la de reembolsos (hoy `terms.html` y `privacy.html` tienen puntos «Por confirmar»). Los videos de pago se suben desde el panel: los de `site/media/` son públicos.

## Cuentas

- **En la demostración**, el botón «Iniciar sesión» lleva a `site/login.html`. Cualquier correo y contraseña abre el campus (`site/campus.html`) con una cuenta de ejemplo; la contraseña no se guarda ni se envía. Con `admin@demo.solara` o `colaborador@demo.solara` se abre el panel de demostración. La cuenta y sus compras salen de `demoAccount` en `site/js/data.js`, y todo queda solo en ese navegador.
- **Con el servidor**, las cuentas son reales: registro, acceso, «¿Olvidaste tu contraseña?», inicio con Google, y un campus que guarda el progreso, los certificados, los créditos y los favoritos. Microsoft y Apple dicen «Próximamente» hasta tener sus claves.

Las tablas están en `server/migrations/`. `cloudflare/schema.sql` fue la primera propuesta y ya no se usa: no la apliques.

## Buscadores (SEO)

Cada curso tiene una página estática en español (`site/es/courses/`) y otra en inglés (`site/courses/`), con dirección limpia y el contenido ya escrito en el HTML, por ejemplo `/es/courses/fieldwork-fundamentals` y `/courses/fieldwork-fundamentals`. Como están una carpeta más adentro, llevan `<base href="../">` para que sus enlaces apunten a la raíz del sitio. La dirección con parámetros `curso.html?curso=` sigue funcionando y apunta a la página estática con su enlace canónico; en Cloudflare, las direcciones viejas (`/curso-campo`, `/course-…`) redirigen a las nuevas.

Después de cambiar `site/js/data.js` o la plantilla `course.html`, vuelve a generar las páginas y el sitemap:

```powershell
npm.cmd run seo:build
```

**Con el servidor**, esas páginas y el mapa del sitio se entregan con lo que hay en ese momento en la base de datos: título, descripción, precio, cursos y artículos nuevos. Ahí no hace falta correr el comando al cambiar algo en el panel (ver [`server/README.md`](server/README.md) → «Páginas para buscadores»).

El comando también genera `site/sitemap.xml`. Las páginas llevan título y descripción propios, enlace canónico, `hreflang` entre los dos idiomas, Open Graph y datos estructurados (`Course` y `BreadcrumbList`). `site/robots.txt` les pide a los buscadores que no entren a la API. El pago, el acceso, las clases, el campus y el panel no salen en los buscadores porque cada página lleva `noindex`. Una prueba avisa si alguna página generada quedó desactualizada respecto a su plantilla.

Los grabados verdes del sello del inicio de sesión salen de las fotos de Costa Rica con `node scripts/engrave-images.mjs todos`, o con el nombre de un lugar. Cada lugar tiene su dibujo en `scripts/grabados/`; el de Cartago es la imagen original y no se toca. Para reducir el peso de los grabados y del pie de página de `site/media/`, usa `node scripts/optimize-images.mjs` (no toca las fotos, para no quitarles nitidez). Las fotos que vienen con el sitio tienen copias en WebP (`site/media/480/`, `960/`, `1280/` y una del ancho de la original, `1400/` o `1920/`): el navegador baja la que alcanza para el tamaño en que se ve la foto. Si cambias una de esas fotos en la carpeta, o agregas otra a la lista de `site/js/photos.js`, vuelve a crearlas con `node scripts/photo-sizes.mjs`. Las que se cambian desde el panel no necesitan nada: el servidor entrega la nueva también en lugar de sus copias.
