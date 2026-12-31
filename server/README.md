# Servidor de Solara (sitio + base de datos + panel de administración)

Un Worker de Cloudflare que entrega el sitio de `site/` y agrega lo que un sitio estático no puede hacer:

- **Cuentas reales**: registro, acceso, sesiones y cambio de contraseña.
- **Pagos con PayPal**: el servidor calcula el total y valida el cupón. Solo da acceso cuando PayPal confirma el cobro. Hoy están apagados (ver «PayPal: qué falta para encenderlo»).
- **Videos protegidos**: `/media/<curso>-<n>.mp4` se entrega solo a quien tiene acceso a esa clase.
- **Progreso del campus**: queda guardado en la cuenta y se ve en cualquier dispositivo.
- **Páginas para buscadores**: la ficha de cada curso, los artículos y el mapa del sitio salen de la base de datos.
- **Mensajes de «Escríbenos»**: llegan al panel.
- **Panel de administración en `/admin`**: cursos, clases, videos, imágenes, escuelas, rutas, personas, pedidos, reembolsos, cupones, mensajes, ajustes del sitio, registro de cambios, exportación a CSV y descarga de ingresos en Excel (Pedidos → «Descargar ingresos (Excel)»: resumen por mes, por curso y detalle de pagos; el archivo se arma en el navegador con `/api/admin/income`, solo para administradores).

Es un Worker **distinto** del de mantenimiento (`../wrangler.jsonc`, que hoy responde en solarafieldschool.com), así que trabajar aquí no cambia el sitio publicado.

Sin el servidor, por ejemplo en GitHub Pages, `site/` sigue funcionando igual que antes, en modo demostración.

## Piezas

| Pieza | Dónde |
| --- | --- |
| Base de datos (Cloudflare D1, SQLite) | `migrations/`, que se aplican en orden |
| Archivos subidos: videos e imágenes (Cloudflare R2) | bucket `solara-files` |
| API | `src/` (ver «Arquitectura») |
| Panel | `site/admin.html`, `site/css/admin.css` y `site/admin/` (ver «Panel en MVC») |
| Conexión del sitio con la API | `site/js/backend.js`, llamado desde `site/js/data.js`. `site/js/campus-sync.js` guarda el campus |
| Cabeceras de los archivos que no pasan por el Worker | `site/_headers` |

## Entornos

Una sola base de código, tres comportamientos. Cada parte detecta sola dónde corre:

| | GitHub Pages | Tu computadora | Cloudflare |
| --- | --- | --- | --- |
| Entorno | `demo` | `development` | `production` |
| Cómo se detecta | Las páginas no traen la marca `solara-env` (no hay servidor). | `APP_ENV=development` en `server/.dev.vars`. | `APP_ENV: "production"` en `wrangler.jsonc` (también si falta). |
| Aviso arriba de la página | «Versión de demostración» | «Entorno local» | Ninguno |
| Cuentas | Cuenta de demostración, solo en el navegador | Reales, base de datos local | Reales, base de datos de producción |
| Panel `/admin` | De demostración: «Administrador» (admin@demo.solara) o «Colaborador» (colaborador@demo.solara), sin contraseña. Datos de ejemplo guardados solo en el navegador | Sí, con cuentas reales | Sí, con cuentas reales |
| «Simular pago aprobado» | Sí (nada es real) | Solo con `DEMO_PAYMENTS=true` | Nunca, aunque se active la variable |
| «¿Olvidaste tu contraseña?» | Aviso (no hay cuentas) | El enlace aparece en la terminal de `server:dev`. Con la clave de Google cargada, además sale el correo de verdad | Llega por correo desde info@ (Gmail de Google Workspace). Sin la clave de Google, pide escribir a la escuela |

Dónde se decide cada cosa:

- **Servidor:** `src/config/environment.js`. Ante cualquier duda usa producción, que es lo más restrictivo.
- **Sitio:** `site/js/environment.js`. Lee la marca `<meta name="solara-env">` que agrega el servidor y, si no la encuentra, se comporta como demostración.

GitHub Pages nunca se conecta a la base de datos ni a las cuentas reales.

## Arquitectura (MVC)

El código del servidor separa los datos, las reglas del negocio, las peticiones y la presentación. Cada capa tiene una sola responsabilidad:

| Capa | Carpeta | Qué hace | Qué no hace |
| --- | --- | --- | --- |
| Rutas | `src/routes.js` | Une cada método y ruta con su controlador. | No tiene lógica. |
| Middleware | `src/middleware/` | Revisa que los cambios vengan del mismo origen (CSRF). | — |
| Controladores | `src/controllers/` (`admin/` para el panel) | Reciben la petición, revisan el permiso, validan, llaman al servicio o modelo, registran el cambio y responden. | No escriben SQL ni deciden reglas del negocio. |
| Validación | `src/requests/` | Revisan formato, tipo, valores permitidos y que existan los registros nombrados (como los Form Requests). | No dependen del estado del negocio. |
| Permisos | `src/policies/` | Roles del personal, acceso a cada clase, pedidos propios y límites sobre la propia cuenta. | — |
| Servicios | `src/services/` | Reglas que cruzan varias tablas: precios y cupones, pagos, reembolsos, publicar, renumerar clases, el último administrador. | No leen la petición HTTP. |
| Modelos | `src/models/` | Acceso a cada tabla y conversión de datos (centavos a dólares, listas JSON). | No tienen reglas ni HTTP. |
| Configuración | `src/config/` | Qué cambia en cada entorno (`environment.js`) y qué imágenes, videos y logos trae el sitio (`siteMedia.js`). | No tiene reglas ni SQL. |
| Infraestructura | `src/lib/` | Respuestas y errores, sesiones, contraseñas, PayPal, correo, entrega por partes y registro de cambios. | — |
| Vista | `site/` (el panel en `site/admin/`) | Muestra lo que entrega la API. | Ocultar un botón nunca reemplaza el permiso del servidor. |
| Correos | `src/views/mail/` | Asunto, texto y HTML de cada correo, en el idioma de la cuenta. Todo texto se escapa. | No envían: eso lo hace `src/lib/mail.js`. |
| Buscadores | `src/views/pageHead.js` | Título, descripción y datos estructurados de cursos y artículos. | No leen la base: los datos se los da `src/services/SeoService.js`. |
| Mensajes en inglés | `src/views/messages.js` | La traducción de cada mensaje que escribe el servidor y puede leer una persona, en el sitio o en el panel. Está en `site/js/server-messages.js`, porque también la usa la demostración del panel. | No traducen los textos fijos del panel: eso lo hace `tr` en `site/admin/core/language.js`. |

Las operaciones que cambian varias filas a la vez usan `DB.batch`, que en D1 es atómico. Así se hacen el pago (pedido, matrículas y uso del cupón), el reembolso, la renumeración de clases y el cambio de tema de una escuela.

Para agregar una función nueva:

1. La consulta va al modelo.
2. La validación va a `requests/`.
3. La regla, si cruza tablas o depende del estado, va a un servicio.
4. El controlador une todo.
5. La ruta va en `routes.js`.
6. La prueba va en `tests/unit/`.

### Panel en MVC (`site/admin/`)

El panel también separa modelo, vista y controlador. Corre en el navegador y habla con la API.

| Capa | Carpeta | Qué hace | Qué no hace |
| --- | --- | --- | --- |
| Modelo | `models/` (uno por tema: `catalog.js`, `people.js`, `calls.js`… sobre `api.js`) | Todas las llamadas a la API, una función por operación. | No arma HTML. |
| Vista | `views/` (una por sección) | Funciones que reciben datos y devuelven HTML. Todo texto se escapa. | No llaman a la API ni manejan eventos. |
| Controlador | `controllers/` (uno por sección) | Pide datos al modelo, muestra la vista y responde a los botones y formularios. | No escribe HTML largo ni URLs de la API. |
| Compartido | `core/` | Formato de dinero y fechas, campos de formulario, ventanas, avisos y estado de la sesión. | — |
| Arranque | `app.js` | Acceso, menú y rutas: cada sección (`#/courses`, `#/people`…) va a su controlador, que se carga al abrirla. | No importa controladores de secciones de forma fija. |

Para agregar una sección: su controlador va en `controllers/`, y `SECTIONS` de `app.js` dice su permiso, cómo se carga (`open: () => import('./controllers/x.js')`) y qué funciones dibujan la lista y la ficha (`list`, `detail`). La dirección del `import()` va escrita completa y con comillas simples: al publicar se le agrega la versión. Si se publica una versión nueva mientras alguien tiene el panel abierto, la sección que abra después llegaría con piezas de las dos versiones: `app.js` lo nota (`mixed()` de `core/state.js`) y recarga la página, o lo avisa si hay algo a medio escribir.

Las vistas no dependen del navegador, así que se prueban con `npm.cmd run test:admin` (`tests/admin/`).

**En la versión de demostración** (GitHub Pages, sin servidor), `models/api.js` no usa la red: las mismas llamadas las responde `models/demo/`. Cada dirección pide ahí el mismo permiso que en el servidor: `tests/admin/parity.test.mjs` compara las dos listas.

- `store.js` tiene los datos de ejemplo, armados a partir de `site/js/data.js` y guardados solo en el navegador.
- `server.js` atiende las mismas rutas con los mismos permisos por rol.
- Los controladores y las vistas no cambian.
- En desarrollo y producción esa carpeta nunca se carga.

### Roles

| Rol | Qué puede hacer |
| --- | --- |
| **admin** | Todo. |
| **editor** (en el panel, «Colaborador») | Catálogo (cursos, clases, videos, subtítulos, preguntas de práctica, imágenes, escuelas y rutas), tareas de los cursos y sus entregas, blog, chat con los estudiantes, notificaciones, mensajes y la agenda del equipo. No cambia precios ni marca clases como vista previa gratis. En el blog solo borra sus propios artículos y solo retira las notificaciones que envió. En las entregas y en el equipo ve nombres, nunca correos. No ve ventas, cuentas de personas, interesados, correos, ajustes ni el registro. |
| **student** | Su propio campus. |

Los permisos están en `src/policies/StaffPolicy.js`, y el panel los recibe en `/api/admin/me`. Una sección sin permiso no sale en el menú; si se abre por un enlace, explica que hay que pedírsela a la administración.

**Inicio del panel** (`GET /api/admin/dashboard?days=7|30|90`, 30 si no se pide otro). Ingresos, estudiantes y matrículas traen lo del periodo y lo del anterior de igual largo. El panel compara con cantidades, no con porcentajes; si antes no hubo nada, lo dice. Solo la administración recibe estas cifras.

**Descargas en CSV y Excel.** `GET /api/admin/export/:tipo` entrega el CSV. Con `?format=rows` entrega columnas y filas en JSON, y el panel arma el Excel en el navegador (`site/admin/core/download.js` con `core/xlsx.js`). Los dos respetan los filtros de la lista, piden el mismo permiso y quedan en el registro de cambios. Los encabezados salen en el idioma de quien descarga y están en `site/js/export-columns.js`.

**Notificaciones** (panel → Notificaciones, permiso `notify`). Llegan a la bandeja del campus, nunca por correo.

- Van a todos los estudiantes, a los de un curso o a una persona por su correo. Para un grupo, el servidor responde primero cuántas personas son y pide confirmar. Las «novedades» solo llegan a quienes aceptaron recibirlas.
- Un colaborador ve las que envió el equipo a un grupo y las suyas. Las automáticas y los nombres de quienes las recibieron son solo de administración.
- Límite: 20 envíos por persona del equipo cada 15 minutos.

**Mensajes de «Escríbenos»** (permiso `feedback`). Un colaborador responde en el chat si la persona escribió con su cuenta. Si no, usa «Pasar a la administración» (`PUT /api/admin/feedback/:id/escalation`), que es quien puede responder por correo.

### Estados de venta de un curso

| En el panel | Qué ve la persona | Se puede comprar |
| --- | --- | --- |
| **Próximamente** | Sin precio; fecha estimada si la hay; botón «Avísame». | No. Deja nombre, correo y, si quiere, teléfono (sin cuenta). Van a «Interesados» (solo administrador), con descarga en Excel y CSV. |
| **Early Bird** | Precio anticipado, el regular tachado y la fecha de lanzamiento; botón «Reservar». | Sí, al precio anticipado. Las clases se abren solas el día del lanzamiento. |
| **Disponible** | Precio regular; botón «Comprar ahora». | Sí, con acceso inmediato. |

Early Bird tiene una sola fecha, la de lanzamiento. El precio anticipado vale hasta ese día, incluido; al día siguiente vuelve el regular. Las fechas son días de Costa Rica. En la base se guarda como `coming_soon` con `early_price_cents` y `launch_date` (migración 0004). La regla está en `src/lib/courseSale.js` y su copia para el navegador en `site/js/course-sale.js`. Las promociones se hacen con cupones.

### Programar, duplicar y ver antes de publicar

- **Artículos programados.** Un artículo publicado con fecha futura no sale en el sitio, el buscador ni el mapa hasta esa hora de Costa Rica. No hace falta ninguna tarea: se decide al consultarlo.
- **Avisos programados** (`ScheduledNoticeService.js`, tabla de `0018_scheduled_notices.sql`). Salen cuando alguien abre su bandeja, su cuenta o la lista del panel después de la hora, y a más tardar con la tarea diaria. A quién le toca se decide al enviarlo. Hasta 90 días adelante y 30 en espera. Si uno falla, los demás salen igual. Un curso con avisos por salir no se borra (409): primero se cancelan en Notificaciones.
- **Avisar a una parte del curso.** Quienes no han empezado, van avanzando, se detuvieron (7, 14 o 30 días) o terminaron. Un recordatorio no le llega a la misma persona más de una vez cada 7 días por curso. Tampoco se puede programar para un día en que el curso todavía no esté abierto.
- **Duplicar.** Un curso, una clase o un artículo se copian siempre en borrador, sin ventas, estudiantes, videos, subtítulos ni archivos. El precio solo lo copia quien puede ponerlo.
- **Vista previa.** `course.html?course=<id>&preview=1` pide `GET /api/admin/courses/:id/preview` (permiso `catalog`). El borrador no sale en `/api/site-data`.

### Páginas para buscadores

El Worker escribe en cada página lo que hay en ese momento en la base (`src/controllers/PageController.js` y `src/services/SeoService.js`):

- **Cursos.** `/courses/…` y `/es/courses/…` son las páginas que genera `npm.cmd run seo:build`. Al entregarlas se actualizan el título, la descripción, el precio y los datos estructurados con lo guardado en el panel. Las clases y los demás textos los actualiza el navegador al abrir la página.
- **Direcciones de antes, en español.** `/organizaciones`, `/cursos/campo` y las demás llevan a la de ahora con un 301 y sus parámetros (`PageController.js`, con la tabla de `site/js/addresses.js`). En GitHub Pages lo hace la página corta que queda en cada una.
- **Cursos creados en el panel.** No tienen página generada: se ven en `/course?course=<id>`, con su propio título, descripción y precio. `/cursos/<id>` y la dirección en inglés, que sale del título en inglés, llevan ahí.
- **Artículos.** `/article?post=<id>` lleva su título, descripción e imagen. En el panel → Blog se pueden escribir un título y una descripción solo para buscadores; si están vacíos, se usan los del artículo.
- **Lo que no existe o no está publicado** responde 404 y pide a los buscadores que no lo guarden.
- **Mapa del sitio.** `/sitemap.xml` parte del archivo generado, quita los cursos que ya no se muestran y agrega los artículos publicados y los cursos creados en el panel.

Si la base falla, la página se entrega como está en el archivo. En GitHub Pages no hay Worker: se ven los archivos generados.

### Mensajes de error en los dos idiomas

El código escribe los mensajes en español: errores, conflictos, preguntas para confirmar y notas de los pedidos. El sitio y el panel envían el idioma de la página en la cabecera `X-Solara-Language`; si es `en`, la respuesta lleva la traducción de `site/js/server-messages.js`. Si agregas un mensaje, agrega ahí su traducción: `tests/unit/messages.test.mjs` revisa todo el servidor y la demostración del panel, y falla si falta alguna. Si el mensaje lleva un número, escribe el singular y el plural.

### El panel en inglés y en español

El panel abre en inglés y se puede pasar a español. El servidor cumple estas reglas en los dos idiomas:

- **Nombres.** Donde un dato llega en español (`title`, `course_title`, `items`, `target_name`), a su lado va el mismo en inglés (`title_en`, `course_title_en`, `items_en`, `target_name_en`). Las búsquedas encuentran por cualquiera de los dos.
- **Descargas CSV.** `/api/admin/export/<lista>?lang=en` trae los encabezados, los valores y el nombre del archivo en inglés. Sin `lang`, en español.
- **Formularios.** Va primero el inglés, pero basta con escribir el título en un idioma: el que falta copia al otro. En descripciones y resúmenes se guarda solo lo escrito, y el sitio usa el otro idioma donde falta. Un curso, una clase o un artículo con un solo idioma sale en el panel con «Revisar traducción». Si los dos textos eran iguales y se corrige solo el inglés, el panel pregunta qué hacer con el español (`askAboutSpanish`, en `site/admin/core/ui.js`).
- **Identificador.** Es el del formulario; si no trae uno, sale del título en inglés.
- **Idioma de cada persona.** Si nadie lo dice, las cuentas, los interesados, los mensajes, el chat y los correos quedan en inglés.

### Campus en varios dispositivos

El campus lee y escribe en el navegador, y `site/js/campus-sync.js` envía cada cambio a la cuenta (`PUT /api/me/state/:key`).

- **Sin conexión o con la sesión vencida,** el cambio queda anotado en el navegador y se envía cuando se puede. No se pierde al cerrar la pestaña.
- **Dos dispositivos a la vez.** Cada envío dice de qué valor partió, y `src/lib/stateMerge.js` lo une con lo guardado:
  - lo que se agregó se suma y lo que se quitó se respeta;
  - si los dos cambiaron lo mismo, vale el último en guardar;
  - de las notas quedan las líneas de los dos, y el tiempo de estudio se suma;
  - si los dos cambiaron la misma anotación del calendario, se une dato por dato y se suman los días marcados como hechos;
  - las salidas de campo (`solara-demo-outings`) también se unen dato por dato, y sus dos textos largos, como las notas. Lo unido puede pasar del límite que hay al escribir; no se corta. Cada salida dice en `book` en qué cuaderno está, y los cuadernos (`solara-demo-notebooks`) se unen uno por uno.
- **Si la respuesta se pierde.** El navegador recuerda qué alcanzó a enviar y repite ese mismo envío, así que nada se suma dos veces. Hay un caso raro sin cubrir: si justo entonces otro dispositivo guarda tiempo de estudio, ese tramo puede contarse doble.
- **Clases que cambian de número.** El avance se guarda por número de clase. Al mover o borrar clases en el panel, el servidor renumera lo guardado y sube `courses.lessons_version`. Una página abierta desde antes no puede marcar una clase por otra: recibe 409 `lessons_changed` y pide volver a cargar.
- **Aviso en la página.** El evento `solara:sync` dice cómo va: `saving`, `saved`, `offline`, `expired` (hay que volver a entrar), `rejected` (el servidor no aceptó el cambio, por ejemplo una nota demasiado larga) o `outdated` (las clases cambiaron de orden: hay que volver a cargar la página).

### Confirmaciones y dos personas editando

- **Cambios que afectan a otras personas.** El servidor responde 409 con el código `needs_confirmation` y un mensaje con cuántas son. El panel pregunta y, si aceptan, repite la llamada con la cabecera `X-Solara-Confirm: 1`. Pasa al:
  - dejar un curso en un estado en el que sus estudiantes no verían las clases;
  - borrar un curso con interesados;
  - borrar una clase que alguien ya completó.
- **Dos personas en el mismo curso, clase o artículo.** El formulario devuelve el `updated_at` que recibió al abrirse. Si otra persona guardó antes, la respuesta es 409 con el código `stale` y no se cambia nada, para no pisar lo de la primera.
- **Lo que no tiene `updated_at`** (cupones, convenios, escuelas, rutas, respuestas guardadas y ajustes). El panel manda en `before` lo que mostraba el formulario al abrirse y el servidor lo compara con lo guardado (`ensureUnchanged` en `src/lib/validate.js`). Si cambió, responde el mismo 409 `stale`. Repetir un guardado que ya entró no es un choque, y sin `before` se guarda como siempre.
- **La nota y el estado de un mensaje.** El panel manda solo lo que cambió (`feedbackChange` en `site/js/changed-meanwhile.js`). Dos notas distintas responden 409 `conflict` con la otra en `details.current`, y guardar una nota no vuelve a abrir un mensaje que otra persona resolvió.
- **Dos cuentas en el mismo navegador.** El campus y el panel mandan `X-Solara-Account` con la cuenta que muestra la página. Si en otra pestaña entró otra, el servidor responde 409 `other_account` y no hace nada.
- **La ficha de una persona** manda solo los campos que se cambiaron. Así, una ficha que quedó abierta no devuelve un rol que ya se quitó ni reactiva una cuenta suspendida.

### Datos de la cuenta

Siguen las políticas 1.0 (Condiciones §3 y Privacidad §3). La migración 0009 agrega las columnas a `users`.

- **Obligatorios al registrarse:** nombre, apellidos, correo, contraseña y país de residencia (código de 2 letras; `OT` es «otro país»).
- **Opcionales:** teléfono o WhatsApp, profesión u ocupación y último nivel educativo (`EDUCATION_LEVELS` en `src/models/User.js`, con la misma lista en `site/js/account-fields.js`).
- **Lo que la persona aceptó:** la versión de las condiciones y la fecha (`terms_version`, `terms_accepted_at`), cuándo confirmó ser mayor de 18 años y si quiere recibir novedades y promociones, con la fecha del último cambio. Las novedades son una casilla aparte, sin marcar.
- `full_name` se arma con nombre y apellidos; lo usan los certificados, los pedidos y los correos.
- La versión vigente está en `src/config/legal.js` y debe coincidir con `VERSION` en `site/js/legal.js`. Una prueba lo revisa. Al publicar una versión nueva de las condiciones, cambia las dos.

En el panel, la ficha de cada persona muestra y corrige todos estos datos. También marca o quita las novedades si la persona lo pide, y muestra en modo de solo lectura lo que aceptó al registrarse. Las cuentas creadas antes de la 0009 tienen el nombre separado en la primera palabra y el resto, y aparecen «sin registro» de lo aceptado.

### Inicio rápido (Google, Microsoft y Apple) y «Completa tus datos»

Entrar sin contraseña con OpenID Connect (`src/lib/oauth.js`, `src/services/QuickSignInService.js`, `src/controllers/QuickSignInController.js`; migración 0010).

- **Flujo.**
  1. `GET /api/auth/oauth/<servicio>?next=…` guarda un «state» de un solo uso (10 minutos) en `oauth_states` y en una cookie temporal (`solara_oauth`), y lleva al servicio.
  2. El servicio vuelve a `/api/auth/oauth/<servicio>/callback`. Apple lo hace con un formulario (POST) desde su sitio; por eso esa ruta está en `CROSS_ORIGIN_ALLOWED`.
  3. El servidor cambia el código por el id_token directamente con el servicio. Revisa emisor, destinatario, vencimiento, nonce y la cookie, y abre la sesión.
- **Cuentas.**
  - La primera vez se crea la cuenta sin contraseña (`disabled$…`). Se puede elegir una después con «¿Olvidaste tu contraseña?».
  - Si ya hay una cuenta con ese correo, se une solo si el servicio verificó el correo.
  - Cada servicio queda en `user_identities`, y la ficha del panel muestra «Cómo entra».
- **Completa tus datos.**
  - Si a una persona estudiante le falta nombre, país, la confirmación de mayoría de edad o aceptar las condiciones vigentes (`missingDetails` en `AccountService`), `/api/me` lo dice en `user.missing`.
  - En ese caso el sitio la lleva a `login.html#complete-profile` antes del campus, la clase o el pago, y guarda con `PUT /api/me/details`.
  - El equipo no pasa por este paso.
- **Activar un servicio.** Un servicio aparece activo en el sitio (`quickSignIn` en `/api/site-data`) solo cuando tiene todas sus claves; si no, sale como «Próximamente». La dirección de regreso que se registra en cada servicio es `https://solarafieldschool.com/api/auth/oauth/<servicio>/callback`. Para probar en tu computadora, abre el sitio con `localhost` y no con `127.0.0.1`: la dirección de regreso tiene que ser igual a la registrada.
  - **Google** (Google Cloud Console → «Google Auth Platform», antes «Pantalla de consentimiento de OAuth»):
    1. Público **Externo** (con «Interno» solo podrían entrar cuentas de @solarafieldschool.com). Nombre «Solara Field School», correo de asistencia info@.
    2. «Desarrollo de la marca»: página principal, `/privacy.html` y `/terms.html` del dominio, y `solarafieldschool.com` como dominio autorizado.
    3. «Clientes» → «Crear cliente», tipo **Aplicación web**, con estas direcciones de regreso:
       - `http://localhost:8787/api/auth/oauth/google/callback`
       - `https://solarafieldschool.com/api/auth/oauth/google/callback`
    4. Al crearlo, **descarga el JSON** (Google muestra la clave secreta solo en ese momento) y cárgalo; después borra el archivo:
       - En tu computadora: `npm.cmd run server:oauth-keys -- google C:\ruta\client_secret_….json`
       - En Cloudflare: lo mismo con `--remote` (guarda `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` como secretos).
    5. Mientras «Público» diga «Prueba», solo entran los usuarios de prueba que agregues ahí. Para abrirlo a todos: «Publicar app». Con solo nombre, correo y foto de perfil no hace falta la revisión de Google, mientras no subas un logo (el logo sí la pide).
  - **Microsoft y Apple**: ver la sección siguiente.

### Microsoft y Apple: qué falta

Hoy los dos botones dicen «Próximamente» porque no tienen claves. El código ya está listo: cada botón se activa solo cuando están todas las claves de su servicio. No probado aquí con cuentas reales.

**Microsoft**

1. En [entra.microsoft.com](https://entra.microsoft.com) → «Registros de aplicaciones», crea una app para cuentas de cualquier organización y cuentas personales.
2. Agrega la plataforma **Web** con estas direcciones de regreso:
   - `http://localhost:8787/api/auth/oauth/microsoft/callback`
   - `https://solarafieldschool.com/api/auth/oauth/microsoft/callback`
3. En «Certificados y secretos», crea un secreto de cliente y copia su **valor** (no su id). Anota cuándo vence: ese día hay que crear otro.
4. Carga el «Id. de aplicación (cliente)» y el valor del secreto. El comando los pregunta y no muestra el secreto:

   ```powershell
   npm.cmd run server:oauth-keys -- microsoft
   npm.cmd run server:oauth-keys -- microsoft --remote
   ```

   El primero los guarda en tu computadora (`server/.dev.vars`) y el segundo en Cloudflare, como `MICROSOFT_CLIENT_ID` y `MICROSOFT_CLIENT_SECRET`.

**Apple**

Necesita la cuenta pagada de Apple Developer. No acepta `localhost`: solo se puede probar en el dominio publicado.

1. En [developer.apple.com](https://developer.apple.com/account) → «Certificates, Identifiers & Profiles», crea un **App ID** con «Sign in with Apple» y después un **Services ID** unido a él.
2. En el Services ID, configura «Sign in with Apple» con el dominio `solarafieldschool.com` y esta dirección de regreso: `https://solarafieldschool.com/api/auth/oauth/apple/callback`.
3. En «Keys», crea una llave con «Sign in with Apple» y descarga el archivo `.p8`. Apple solo lo deja descargar una vez.
4. Guarda las cuatro claves en Cloudflare. `server:oauth-keys` no carga las de Apple, así que se guardan una por una:

   ```powershell
   npx.cmd wrangler secret put APPLE_CLIENT_ID --config server/wrangler.jsonc
   npx.cmd wrangler secret put APPLE_TEAM_ID --config server/wrangler.jsonc
   npx.cmd wrangler secret put APPLE_KEY_ID --config server/wrangler.jsonc
   Get-Content C:\ruta\AuthKey.p8 -Raw | npx.cmd wrangler secret put APPLE_PRIVATE_KEY --config server/wrangler.jsonc
   ```

   `APPLE_CLIENT_ID` es el Services ID, `APPLE_TEAM_ID` el id del equipo, `APPLE_KEY_ID` el de la llave y `APPLE_PRIVATE_KEY` el contenido del `.p8`.

### Certificados con folio y LinkedIn

Migración 0011, `src/models/Certificate.js` y `src/services/CertificateService.js`.

- **Emisión.** Al guardar el progreso del campus, el servidor emite un certificado por cada curso con acceso y todas sus clases completadas.
  - Guarda el nombre de la cuenta y el título del curso tal como estaban ese día.
  - El folio tiene la forma `SFS-XXXX-XXXX`, al azar y sin caracteres que se confunden.
  - También se emiten al cargar `GET /api/me/certificates`, por ejemplo para cursos terminados antes de que hubiera folios.
- **Verificación pública.**
  - `GET /api/certificates/:folio` y la página `certificate.html?folio=…` muestran solo lo impreso: nombre, curso, clases, fecha y si es válido.
  - Esa página es el «enlace de la credencial» que se manda a LinkedIn.
  - Si la cuenta se borra, el certificado también.
- **Panel.** En **Personas → ficha → Certificados** se anula un certificado o se vuelve a validar (`PUT /api/admin/certificates/:folio`). La verificación lo muestra como «anulado».
- **LinkedIn.** El campus abre `linkedin.com/profile/add` con:
  - el curso, «Solara Field School» como institución, el mes y el año de emisión;
  - el folio y el enlace de verificación.

  LinkedIn no admite una descripción por este medio. Para que salga el logo de Solara hace falta el número de su página de empresa en LinkedIn (`organizationId`), que todavía no está.
- **Demostración.** Folio de ejemplo `SFS-DEMO-…` sin validez, y «Agregar a LinkedIn» queda apagado.

**Verificar y compartir.** La página de verificación dibuja el certificado con los datos del folio; si se anuló, sale cruzado con «Anulado». La muestra con «sin validez» queda solo para enseñar dónde está el número. La respuesta trae además el id del curso, para enlazar su ficha; no trae correo ni cuenta. En Certificados, «Compartir» crea una imagen de 1200 × 630 (`site/js/certificate-card.js`). Las etiquetas para redes son iguales para todos los folios, así que el enlace pegado no revela el nombre.

### Cursos favoritos

El corazón de las tarjetas de curso y de los artículos del blog guarda la lista en `solara-demo-favorites` (el id del curso, o `post:<id>` para un artículo). Es una clave más del estado del campus (`STATE_KEYS`) y se copia a la cuenta como el resto.

- Solo funciona con sesión iniciada; sin sesión, el corazón ofrece iniciar sesión.
- En el campus, **Mis favoritos** (`#favoritos`) muestra los cursos y artículos marcados.
- En el catálogo, el filtro «Solo mis favoritos» (`?favoritos=1`).

### Convenios y becas con colegios

Migración 0011, `src/models/Agreement.js`, `src/services/AgreementService.js` y `src/controllers/admin/AgreementController.js`.

- **En el panel**, en **Convenios y becas** (solo administración), se crea un convenio con:
  - la institución, un contacto y el número de becas;
  - los cursos que cubre (ninguno marcado es cualquiera a la venta);
  - la fecha de vencimiento y un código, que se escribe o se genera al azar (`BECA-XXXXXX`).
- **Uso de la beca.**
  - El colegio da el código a sus estudiantes.
  - Cada estudiante, con su cuenta, lo escribe en la página del curso («Tengo un código de beca»), con `POST /api/me/scholarship`.
  - Recibe ese curso gratis: el acceso queda como «Beca».
  - Una beca por persona en cada convenio, hasta llenar los cupos. El cupo y el acceso se guardan en un solo lote, para no pasarse del número de becas.
- **Códigos y seguridad.** Un código inexistente, apagado o vencido da siempre el mismo mensaje. Los intentos fallidos cuentan como los del inicio de sesión, para que no se puedan probar códigos al azar.
- **Quién usó cada beca.** Se ve en «Becas usadas» del convenio y en la ficha de la persona.
- **Borrar.** Un convenio con becas usadas no se borra: se desactiva, y quienes ya la usaron conservan su curso.

### Organizaciones (equipos de campamentos)

Migración 0024, `src/models/Organization.js`, `src/services/OrganizationService.js`, `src/policies/OrganizationPolicy.js` y los controladores `OrganizationController.js` (campus) y `admin/OrganizationController.js` (panel).

- **En el panel**, en **Organizaciones** (permiso de ventas), se crea la organización con su plan, sus asientos y su fecha de fin, y se invita a quien la dirige. La lista muestra el enlace de quien dirige, mientras no se use ni venza, y el del equipo, con botón para copiarlos. Todavía no hay cobro: se activa a mano.
- **En el campus**, «Mi organización» (`#organizacion`) solo sale a quien está en un equipo. Quien dirige comparte un enlace o invita por correo, nombra a otras personas para dirigir y saca a quien se va.
- **Los dos campus** (`site/js/campus-space.js`). Es la misma página con otro menú y otro inicio. Quien dirige ve resumen, `#estudiantes`, `#calificaciones`, `#asignaciones`, `#diplomas` y su equipo (`campus-direction.js`); quien pertenece al equipo, sus cursos asignados, fechas y tareas (`campus-team-home.js`). El selector de arriba del menú lleva al campus personal, que sigue completo. En la demostración hay un equipo inventado (`demo-team.js`).
- **Invitación.** `#organizacion/<enlace>` dice de quién es y qué verá la organización, y pide aceptarlo. Sin sesión, pasa antes por el acceso.
- **Asientos.** Cada persona del equipo ocupa uno; quien dirige, solo si también toma cursos. Al salir alguien, el asiento queda libre y esa persona conserva su cuenta y sus certificados.
- **Ruta y asignaciones** (migración 0025, `OrganizationCourse.js` y `TeamTrainingService.js`). En el panel se elige qué cursos abiertos puede usar cada organización; quien dirige los asigna a todo el equipo (también a quien entre después) o a unas personas, con fecha límite. A cada quien le llega un aviso a su campus.
- **Acceso.** El de una organización es una fila de `enrollments` con `organization_id`. Quien ya tenía el curso por su cuenta lo conserva; comprarlo o recibirlo después lo hace propio. Al salir del equipo se quita solo el que dio la organización. Para saber si una persona puede ver sus clases se lee la vista `open_enrollments`, no la tabla: pausa los accesos si la organización se desactiva o 14 días después de terminar su plan.
- **Vida del equipo** (migración 0027, `TeamLifeService.js`). Quien dirige escribe avisos a todo el equipo o a un grupo y ve quién marcó «Enterado», recuerda lo pendiente a quien no ha terminado (en su campus, una vez al día por persona, sin correo), arma grupos y pone el inicio de temporada.
- **Felicitar.** Quien dirige felicita con un clic a quien terminó un curso: le llega un aviso en su campus, una vez por curso.
- **Asesoría** (migración 0031). Quien dirige escribe consultas y ve el plazo de respuesta; se atiende una a la vez. Desde el panel se responde anotando los minutos, o se propone un trabajo a la medida que quien dirige confirma. El tiempo mensual de cada organización se pone en el panel; pasado ese tiempo el plazo sube de 1 a 3 días hábiles hasta el mes siguiente, sin cerrar el canal.
- **Calendario del equipo** (migraciones 0030 y 0046, `team-items.js`). Además de las clases, quien dirige pone tareas, notas, eventos y llamadas, con hora, detalle y enlace, o solo para sí (`private`). Antes era la «Lista de preparación»: sus tareas siguen ahí y `#checklist` lleva al calendario. Una tarea es lo que hay que tener listo, para todo el equipo o un grupo, con fecha si la tiene; cada persona marca lo suyo. Lo que se comprueba en persona lo marca quien dirige (migración 0032). Solo guarda hecho o no hecho: no recibe documentos ni datos médicos.
- **Chat del equipo** (migración 0044, `TeamTalkService`). Cada persona tiene una conversación con quienes dirigen (`/messages/:person`; la suya es `me`); el resto del equipo no la ve. Avisa en el campus una vez por conversación hasta que se lee. La lluvia de ideas se quitó del campus; el servidor conserva sus rutas (`/ideas`) y sus tablas para no borrar datos.
- **Cuándo abre y cierra un curso** (migración 0045, `site/js/course-window.js`). En «Asignaciones», quien dirige pone la fecha de inicio (`opens_on`) y la de fin (`due_on`, el último día abierto) de cada curso. Fuera de esos días nadie del equipo ve sus clases ni sus tareas: lo decide la vista `open_enrollments`, no el navegador. Quien recibió más días lo ve hasta su fecha, y quien compró el curso por su cuenta no depende de esto. El avance y los certificados se conservan. Se avisa al asignarlo, al cambiar las fechas y el día en que abre.
- **Fechas de las clases** (migración 0043). En «Calendario del equipo», quien dirige pone el día en que su equipo debe ver cada clase: tocando un día, arrastrando la clase o repartiendo una por semana (`PUT /api/me/organizations/:id/courses/:course/lessons`). Cada estudiante las ve en la línea de tiempo de «Mis cursos», en «Tareas» y en su calendario, con un aviso por curso al día. En el campus del equipo solo salen los cursos asignados, sin nada que comprar; el campus personal no cambia.
- **Más días** (migración 0029). Quien dirige le pone a una persona su propia fecha en un curso, siempre después de la del curso. El atraso, los recordatorios, el informe y su calendario usan esa fecha. Si la del curso se mueve más allá, vale la del curso.
- **Pedidos de ayuda** (migración 0028). Desde su campus, una persona del equipo le escribe a quien dirige, hasta tres pedidos sin responder. A quien dirige le llega un aviso; al responder o marcarlo atendido, a la persona. Todo dentro del campus, sin correo.
- **Resumen del mes** (`monthlySummary`). Del 1 al 3 de cada mes, la tarea diaria deja en el campus de quien dirige cuántos cursos se terminaron el mes anterior, quién ya acabó y cuántas personas tienen atraso. Una vez por mes.
- **Registro.** Al salir alguien o quitarle un curso empezado, la organización conserva cómo iba ese día (`organization_records`). Lo que haga después es de esa persona y no se ve. Si vuelve a tener el curso, se muestra su avance de ahora.
- **Lo que ve el equipo.** Sus avisos, su propio avance y cuántas personas terminaron cada curso, sin nombres y solo si son cinco o más.
- **Lo que ve quien dirige.** Clases, fecha, notas, temas por reforzar (nota menor que 80 o que la mínima), en qué quedó cada tarea y el certificado, solo de los cursos asignados. Nunca las respuestas, los textos ni los archivos.
- **En `development`** no sale el correo de invitación: el panel y el campus muestran el enlace para copiarlo.
- **En la demostración** está la lista del panel con un ejemplo, pero no la sección del campus.
- **Formación del equipo** (migración 0035, `TeamGrowthService.js`). Quien dirige tiene último día de personal temporal (en la página de cada estudiante), manuales, competencias, resúmenes en PDF y la temporada siguiente. Los recordatorios automáticos y los repasos salen en la tarea diaria. El encendido de los recordatorios está en «Asignaciones», la temporada siguiente en «Calendario del equipo» y volver a invitar en «Equipo e invitaciones». Los puestos, las sedes y las metas por trimestre (el «Plan del año») se quitaron del campus; el servidor conserva sus rutas y sus tablas para no borrar datos. Un manual en PDF se ve sin descargarlo (`GET /api/manual-files/:manual?view=1`, solo dentro del sitio); uno en Word solo se descarga.
- **Manuales** (migración 0047). Quien dirige sube un PDF o un Word de hasta 20 MB (a R2) y lo publica ahora o un día. Su equipo lo ve en «Manuales» (`#handbooks`) y en su inicio, y le llega un aviso, solo desde que se publica; antes, el archivo no existe para el equipo. Los enlaces que se guardaron antes siguen abriendo.
- **Cupo de cursos.** `course_quota` limita los cursos por persona en un trimestre. Vacío, que es lo normal, no cuenta nada.
- **Seguimiento en el panel** (`PilotService.js`): pasos del piloto, encuestas de quien dirige, pagos anotados con su recibo y el tablero. El tablero solo suma el pago mensual escrito en cada organización; las que no lo tienen se cuentan aparte.
- **Suscripción con PayPal** (`SubscriptionService.js`). PayPal es la fuente: el aviso, la tarea diaria y la vuelta de PayPal releen la suscripción y dejan igual lo de aquí. Un cobro que no pasa da 14 días antes de pausar las clases; cancelar deja abierto hasta lo pagado. En tu computadora funciona con las claves de prueba. En producción está cerrada hasta poner `ORGANIZATION_SUBSCRIPTIONS = "true"` en `server/wrangler.jsonc`, y el webhook de PayPal necesita los avisos `BILLING.SUBSCRIPTION.*` y `PAYMENT.SALE.COMPLETED`.
- **Aviso de renovación.** 30 y 7 días antes, en el campus de quien dirige.
- **Permiso de 16 y 17 años** (migración 0033, `ConsentService.js`). Está apagado: se activa por organización en «Editar», cuando la persona abogada haya revisado el texto. Con una invitación de esa organización, el registro pide la fecha de nacimiento; de quien es menor solo se guarda el día en que cumple 18 (`users.adult_on`). Al entrar da el correo de su madre, padre o tutor, y pasa esto:
  1. Sale el correo con el enlace a `permission.html`. Si no hay correo configurado, el enlace solo se ve en el panel, nunca en el campus.
  2. La familia lee y firma, o dice que no. El servidor guarda una copia de lo firmado, la versión y la fecha.
  3. Solara lo aprueba o no (con un motivo) en **Organizaciones → Permisos de 16 y 17 años**.
  4. Se activa la cuenta y recibe los cursos de su equipo.

  Mientras tanto la persona ocupa su asiento, pero su campus solo muestra en qué va (`requireUser` cierra lo demás) y quien dirige ve «Permiso pendiente». La familia puede retirarlo después con el mismo enlace: todo se pausa y el avance se conserva. El texto está en `site/js/consent-text.js`; al cambiarlo, cambia también `CONSENT_VERSION`. Al cumplir 18 ya no hace falta (tarea diaria) y la persona confirma su edad.
- **Borrar.** Una organización que ya tuvo equipo no se borra: se desactiva.

### Créditos y referidos

Los créditos son descuentos en cursos de Solara. No se pueden pasar a otra persona ni cambiar por dinero. Cada movimiento queda en `credit_ledger` (migración 0008), y la misma tarea nunca se premia dos veces: la tabla no admite repetir el mismo motivo y la misma referencia.

| Se gana con | Cuándo lo revisa el servidor |
| --- | --- |
| Perfil completo, clases y cursos terminados | Al guardar el estado del campus (`PUT /api/me/state/:key`). Solo cuentan clases que existen, de cursos con acceso. |
| 7 días seguidos de estudio | Al guardar el estado del campus. Los días los anota el navegador, así que hay límites para que nadie los invente: cuentan desde que existe la cuenta, se premia lo de las últimas cuatro semanas (aunque se guarde tarde) y entre un premio y el siguiente pasan al menos 7 días. |
| Opinión de un curso terminado | `POST /api/me/reviews`. Llega a «Mensajes» del panel con el tema «opinion». |
| Compra pagada | Un porcentaje de lo pagado. |
| Invitación (`?ref=CÓDIGO`) | Quien invita y quien llegó invitado reciben su premio con la primera compra pagada del invitado. Una compra gratis no cuenta. |

Se usan al pagar marcando «Usar mis créditos». El servidor aplica los que alcancen, después del cupón y con el tope del panel. Mientras el pedido está pendiente, los créditos quedan apartados. Si el pedido se cancela, vuelven a estar disponibles. Si se reembolsa, se devuelven los créditos usados y se quitan los que se ganaron con ese pedido.

Las cantidades se cambian en el panel → Ajustes → Créditos y referidos (ajuste `rewards`). En la ficha de cada persona se ven su saldo, su código y sus movimientos, y el equipo puede sumar o restar créditos con un motivo. La regla está en `src/services/RewardService.js`. En el sitio se muestra con `site/js/rewards.js`; en la demostración se calcula en el navegador.

### Chat del campus

Una conversación por estudiante (`src/services/ChatService.js`, tablas de `0015_chat.sql`). La atienden administración y colaboradores en el panel → **Chat**.

**Asesores de las organizaciones** (migración 0034). Quien dirige una organización ve un asesor por turnos, que cambia cada siete sesiones del chat; otra sesión empieza tras 30 minutos sin usarlo. Los nombres, los puestos y el turno están en `site/js/chat-host.js`. El panel dice qué asesor ve esa persona, y cada respuesta conserva el nombre con el que salió. Los estudiantes ven siempre el mismo nombre.

- **En vivo sin conexiones abiertas.** Cada página pregunta por lo nuevo (`…/sync`): cada 3 segundos mientras se conversa, cada 10 después y cada 30 si nadie toca la página. Con la pestaña oculta no pregunta.
- **«En línea ahora».** Solo sale si alguien del equipo tiene el panel a la vista y está «Disponible» (señal cada 30 segundos en `chat_presence`; vale 75).
- **Aviso en la bandeja.** Cada vez que el equipo responde, a la persona le queda una sola notificación por conversación, que se renueva con cada respuesta. Se marca como leída al ver el chat; si ya lo tiene a la vista, en unos segundos.
- **Cuentas que no verían la respuesta.** Si la cuenta se desactiva o pasa al equipo, su conversación deja de contar como «Sin responder» y no se le puede escribir. Sigue en «Abiertas» y «Todas», y vuelve a contar si la cuenta vuelve a ser de estudiante activa.
- **Qué ve un colaborador.** El nombre, los cursos y el avance de quien escribe. El correo, la ficha y empezar una conversación nueva son solo de administración. El estudiante ve «Equipo Solara», nunca quién respondió.
- **De qué se pregunta.** Un mensaje puede llevar un curso, una clase, un pedido o un mensaje del formulario. El servidor revisa que sea de esa persona.
- **Responder un mensaje del formulario** (`POST /api/admin/feedback/:id/replies`): llega al chat de la cuenta con la que se escribió, y solo si dejó ese mismo correo.
- **Registro de cambios.** Quedan anotados cerrar, reabrir, atender, soltar, pasar a la administración, devolver, retomar, las notas del equipo y editar o borrar una respuesta guardada. Lo que se conversa, no.
- **Sin ninguna conversación abierta,** el panel ofrece la que lleva más tiempo esperando, los mensajes del formulario por atender y las respuestas guardadas.

### Llamadas con el equipo

El equipo publica su horario en el panel → **Llamadas** (`#/calls?view=hours`) y cada estudiante elige una hora libre, o propone hasta tres, desde `campus.html#chat`. Permiso `calls`, de administración y colaboradores; quien colabora no ve correos. Tablas de `0021_calls.sql`.

- **Una sola cuenta.** El horario, las horas libres, los estados y los textos de los avisos salen de `site/js/call-rules.js`, que usan el servidor, la demostración y las pantallas. `src/services/CallService.js` hace los cambios.
- **Horas.** El horario se escribe en hora de Costa Rica. Lo demás se guarda en UTC, y cada persona lo ve en la hora de su dispositivo, con la zona escrita.
- **Dos personas por la misma hora.** Se revisa en la misma instrucción que guarda la llamada. Quien llega después recibe 409 con `reason: "taken"`, y su campus vuelve a pedir las horas libres.
- **Estados.** `requested` (si eligió una hora libre, queda apartada), `proposed` (el equipo propuso fechas; no se apartan), `confirmed`, `done`, `missed` y `cancelled`. Cada persona tiene como mucho una en curso.
- **Cambiar una confirmada** la deja otra vez por confirmar, salvo que el horario confirme solo. Quitar horas del horario no cancela las llamadas ya puestas.
- **Sin horario publicado,** el campus lo dice y solo deja proponer una hora.
- **Avisos en la campana.** Confirmada, cambiada, propuesta, cancelada y, el mismo día, «hoy es tu llamada». No se envían correos.
- **Qué se guarda.** El teléfono, solo si la persona pide que la llamen, y la zona horaria de su dispositivo. Si el equipo propone una llamada por teléfono, el número del perfil lo ve solo quien estudia; pasa al equipo cuando acepta la fecha.

### Opiniones de cursos

Al terminar un curso, cada estudiante deja una nota y un texto, y decide si se puede publicar y con qué firma: nombre completo, nombre e inicial o sin nombre. La casilla del permiso viene sin marcar.

- **Una por persona y curso** (`course_reviews`). Sigue llegando el mensaje al equipo, y los créditos se dan una sola vez.
- **Publicar** es solo de administración, una por una, en Mensajes → **Opiniones de cursos** (`PUT /api/admin/reviews/:id`). Quien colabora las lee. Queda en el registro.
- **Cambiar la nota, el texto, la firma o el permiso** la devuelve a «por revisar», también si la persona cambió el nombre de su cuenta. Quitar el nombre (firmar sin él) no. Al quitar el permiso, sale de la portada en ese momento.
- **Límite.** Hasta 10 versiones nuevas por persona cada 15 minutos.
- **Dónde salen.** Solo en la portada. No van en la página del curso ni en los datos para buscadores. `/api/site-data` lleva las publicadas con la firma elegida y nada más de la cuenta.
- **Las de antes** de esta tabla quedan solo en Mensajes: nadie había dado ese permiso.

### Preguntas y testimonios de la portada

Se editan en el panel → Textos del sitio (ajustes `faq` y `testimonials`). Vacíos significa «los originales», que están en `site/js/home-content.js` y usan el sitio, el servidor, el panel y la demostración. `SeoService.homePage` entrega `/` con las preguntas ya puestas en el HTML y en los datos para buscadores.

### Avisar a quienes esperan un curso

- **Quién puede pedirlo.** «Avísame» acepta los cursos Próximamente y, mientras los pagos estén apagados, también los que están a la venta. `src/lib/buyable.js` dice qué se puede comprar hoy: en venta, con precio y con los pagos encendidos.
- **A todos de una vez.** En Interesados y en el Resumen se escribe a todas las personas pendientes de un curso. Sale un correo por persona, y el servidor la aparta antes de enviar (`CourseLead.claim`): nadie recibe dos. Si el curso todavía no se puede comprar, responde 409.
- **En el campus.** Cuando el curso se puede comprar, la tarea diaria avisa una vez a quien tenga cuenta.

### Trabajo en equipo

Panel → **Agenda del equipo** (`#/tasks`), y dentro de cada mensaje, conversación, curso y artículo. Permiso `team`, de administración y colaboradores. Las reglas están en `src/services/TeamService.js` y las tablas en `0017_team_desk.sql`. Nada de esto sale hacia el campus ni manda correos.

- **Pendientes.** Título, detalle, fecha, responsable y un enlace opcional a un curso, artículo, mensaje o conversación. Cualquiera asigna uno a cualquiera y puede marcarlo como hecho; cada quien edita y borra los suyos, y la administración, todos. Sin responsable, son de todo el equipo. El número del menú es lo pendiente de cada quien.
- **Agenda** (`GET /api/admin/agenda`, hasta 100 días). Aperturas de cursos, avisos con fecha, artículos, llamadas y pendientes, con el día de Costa Rica. Los borradores sin fecha salen aparte.
- **Notas del equipo.** Con autor y fecha, sobre un mensaje, una conversación, un curso o un artículo. A propósito, no hay notas sobre una persona. Se borran con aquello de lo que hablan. La nota fija de los mensajes (`feedback.admin_note`) sigue igual.
- **Pasar a la administración.** Con motivo (un pago, un precio, datos personales u otra cosa) y una línea opcional. A quien colabora deja de contarle como pendiente; la administración lo ve en su inicio y lo devuelve con una respuesta, que quien lo pasó lee en el suyo. Resolver el mensaje o cerrar la conversación también cierra el relevo, y pasar algo resuelto lo vuelve a abrir.
- **Registro de cambios.** Quedan anotados crear, editar, terminar, reabrir y borrar pendientes; dejar y borrar notas (sin su texto); y pasar, devolver y retomar (con el motivo, sin la nota).

### Subtítulos y práctica de cada clase

- **Idioma del video** (`lessons.video_language`: `es`, `en` o vacío). El campus lo dice debajo del video. Si el video está en otro idioma que la página y hay subtítulos en el de la página, salen puestos la primera vez; después manda lo que elija la persona.
- **Subtítulos** (`lesson_captions`, uno por clase e idioma). El panel acepta `.vtt` y `.srt` y guarda siempre WebVTT limpio: hasta 200 KB, 2000 líneas y 500 letras por línea. También son la transcripción del aula. Se entregan con el mismo permiso que el video.
- **Preguntas de práctica** (`lesson_questions`, hasta 10 por clase). De 2 a 4 opciones o abiertas, en los dos idiomas. La respuesta correcta nunca viaja con la pregunta: llega al contestar.
- **Lo de cada estudiante** va en el estado del campus (`solara-demo-practice`). Lo que se escribe en una pregunta abierta no se envía ni se guarda. El equipo solo ve cuántas personas respondieron y cuántas acertaron a la primera. Si cambia el tipo, la opción correcta o el número de opciones, las cuentas vuelven a cero.
- La práctica no da créditos ni cambia el certificado.
- El servidor, el panel y la demostración comparten las reglas: `site/js/webvtt.js` y `site/js/practice-rules.js`.

### Tareas de los cursos

Quizzes, cuestionarios, trabajos escritos y actividades de campo (`src/services/CourseWorkService.js`, tablas de `0020_course_work.sql`). Las crean y califican administración y colaboradores (permiso `coursework`).

- **Una sola cuenta.** La nota, la fecha de entrega y el estado se calculan en `site/js/coursework-rules.js`, que usan el servidor, la demostración y las pantallas.
- **Quién las ve.** Quien tiene el curso y ya abrió. Una tarea ajena o en borrador responde que no existe. El equipo las ve como las verá quien estudia, pero no entrega.
- **Respuestas correctas.** No salen del servidor antes de entregar. Después, según lo que eligió el equipo: al entregar, al agotar los intentos o nunca.
- **Fechas.** Vencen al terminar el día en Costa Rica. «N días» cuenta desde que la persona obtuvo el curso, pero nunca antes de publicar la tarea ni de que abran las clases.
- **Intentos y versiones.** Cada entrega es una fila de `submissions`, con una copia de las preguntas. En un quiz vale la mejor nota. Lo demás se puede cambiar hasta que el equipo lo califica; si lo devuelve, la versión devuelta queda en el historial.
- **Entregar una sola vez.** El navegador manda una clave (`client_id`) y repetir el envío devuelve la misma entrega. La base solo admite un borrador por persona y tarea.
- **Archivos.** Hasta 5 por entrega, de 20 MB cada uno. Se revisa el contenido, no solo la extensión. Los descargan su dueño y, ya entregados, el equipo; siempre como descarga.
- **Nada queda suelto en R2.** Al borrar una cuenta, un curso, una tarea o una entrega, la base anota en `file_trash` los archivos que ya nadie usa y el servidor los borra. Si algo falla, lo termina la tarea diaria.
- **Avisos en la campana.** Tarea nueva (si se marca al publicar), calificada, devuelta y «vence mañana» (solo a quien no ha entregado). No se envían correos.
- **Borrar.** Una tarea con entregas no se borra: se archiva. Quien entregó la sigue viendo.
- **Certificado y créditos.** Las tareas no los cambian.
- **En el panel.** Se crean en la ficha del curso → **Tareas del curso** y se califican en **Entregas** (`#/submissions`). El editor está en `#/courses/<curso>/assignments/<id>`. Si un texto está en un solo idioma, el servidor lo copia al otro y el editor lo marca como pendiente de traducir.
- **Pegar varias preguntas** (`site/admin/core/question-text.js`). Un bloque por pregunta: `*` opción correcta, `-` otra opción, `=` respuesta corta válida, `>` explicación, `(2)` sus puntos, `1-5: Poca, Mucha` una escala e `inglés | español` los dos idiomas.

### Pasaporte de campo y días de estudio

Los ocho logros del campus (`site/js/campus-activity.js`) se ven como sellos de una libreta (`#pasaporte`), cada uno con su lámina y un matasellos con la fecha en que se ganó. Cada curso terminado deja una «visa» con el folio de su certificado. Los sellos y la libreta se guardan o comparten como imagen, que se dibuja en el navegador y no se envía a ningún servidor. Es un recuerdo, no un documento, y la página lo dice. En **Mi progreso**, `site/js/campus-days.js` arma el mapa de 16 semanas de estudio.

## En tu computadora

Necesitas Node.js **22.19 o superior** y haber corrido `npm.cmd ci` en la carpeta principal (ver `README.md` → «Instalar y ejecutar desde cero»). `npm.cmd ci` ya instala Wrangler: los comandos usan siempre esa versión, aunque tengas otra en la computadora.

```powershell
npm.cmd run server:migrate
npm.cmd run server:seed
```

`server:migrate` crea las tablas; córrelo otra vez cuando el código traiga una migración nueva. `server:seed` carga los cursos, escuelas, rutas y artículos de ejemplo de `site/js/data.js` y `site/js/posts.js`.

**Volver a sembrar** no cambia lo que ya existe, pero crea otra vez lo de ejemplo que se haya borrado en el panel. Se le pueden agregar opciones después de `--`:

- `npm.cmd run server:seed -- --demo` agrega los cupones de ejemplo `BIENVENIDA10` y `CAMPO5`.
- `npm.cmd run server:seed -- --reset` vuelve a los textos, precios y estados del proyecto, y pierde lo cambiado en el panel en esas mismas filas. De cada clase conserva el video, la duración y el orden, y no repite las notificaciones que ya salieron. En producción (`--remote --reset`) pide escribir «reemplazar».

Crea tu archivo de variables a partir de la plantilla. No se sube a git:

```powershell
Copy-Item server/.dev.vars.example server/.dev.vars
```

La plantilla explica cada variable. Las dos que trae activas bastan para empezar: `APP_ENV=development` y `DEMO_PAYMENTS=true`.

`APP_ENV=development` marca tu computadora como entorno local (ver «Entornos»). Sin esa línea, el servidor se comporta como producción.

El enlace de «¿Olvidaste tu contraseña?» siempre aparece en la terminal; además:

- Con la clave de Google cargada (`npm.cmd run server:google-key -- archivo.json`, ver «Correo saliente»), el correo **sale de verdad** desde info@ con Gmail. Prueba solo con correos reales que controles.
- Con `MAIL_PROVIDER=cloudflare` en `.dev.vars`, `wrangler dev` solo simula el correo: no sale a internet y la terminal dice en qué archivo quedó (`server/.wrangler/tmp/email/…/email-html/…html`).

Luego crea tu cuenta de administrador e inicia el servidor:

```powershell
npm.cmd run server:admin -- --email tu@correo.com --name "Tu nombre"
npm.cmd run server:dev
```

`server:admin` te pide la contraseña en la terminal. Con el servidor iniciado, abre http://localhost:8787 para ver el sitio y http://localhost:8787/admin para el panel. Usa `localhost` y no `127.0.0.1`: son sesiones distintas, y Google solo acepta la primera.

**Pedidos simulados (solo local).** Para probar Pedidos, Personas, el Resumen y el Excel de ingresos con datos:

```powershell
npm.cmd run server:simulate
```

Crea 25 personas (`…@simulacion.test`, sin contraseña: no pueden entrar) y hasta 60 pedidos `SIM-0001`… (nadie compra dos veces el mismo curso, así que con pocos cursos a la venta salen menos) de los últimos 6 meses, con pagos, reembolsos, cupones, pendientes, fallidos y cancelados, y el acceso a los cursos de los pagados. Volver a correrlo reemplaza la simulación anterior. Para borrarla: `npm.cmd run server:simulate -- --clean`. El script se niega a usar `--remote`: nunca toca Cloudflare.

`DEMO_PAYMENTS=true` muestra «Simular pago aprobado» en lugar de cobrar. Úsalo **solo** en tu computadora.

Para probar el servidor:

```powershell
npm.cmd run server:test
```

El comando corre dos tipos de prueba, y ninguno toca la base de `server:dev`:

- **Pruebas unitarias** (`tests/unit/`): validaciones, permisos y reglas del negocio sobre una base SQLite en memoria con las mismas migraciones.
- **Prueba de punta a punta** (`tests/run-e2e.mjs`):
  1. Crea una base nueva en `server/.wrangler/test-state`.
  2. Levanta `wrangler dev` en el puerto 8790, con sus propias variables: no lee `server/.dev.vars` ni envía correos.
  3. Recorre la API (`tests/api-smoke.mjs`) y las páginas para buscadores (`tests/pages-smoke.mjs`). Si una de las dos falla, el resultado es de fallo.
  4. Apaga el servidor y borra esa base.

Para correr cada tipo por separado, usa `server:test:unit` o `server:test:e2e`. Si el puerto 8790 está ocupado, elige otro:

```powershell
$env:E2E_PORT = '8792'; npm.cmd run server:test:e2e
```

Las pruebas del sitio (`npm.cmd run test:site`) usan el puerto 8875, que se cambia con `SITE_TEST_PORT`.

`npm.cmd run server:smoke` corre `api-smoke.mjs` contra el servidor que ya está iniciado en el puerto 8787. Esa sí crea cuentas `@example.test`, pedidos y archivos en tu base local. Antes de cambiar nada revisa que el servidor esté preparado y, si no, dice qué le falta.

### Solución de problemas

| Qué pasa | Qué hacer |
| --- | --- |
| «Faltan las dependencias del proyecto» | Corre `npm.cmd ci` en la carpeta principal. |
| El sitio abre, pero crear una cuenta o entrar da error | Faltan las tablas o el catálogo: `npm.cmd run server:migrate` y `npm.cmd run server:seed`. |
| Se ve el sitio, pero no «Entorno local» arriba | Falta `APP_ENV=development` en `server/.dev.vars`. |
| Cambiaste `server/.dev.vars` y no se nota | Apaga `server:dev` con `Ctrl + C` y vuelve a iniciarlo. |
| Google dice que la dirección de regreso no coincide | Abre el sitio con `localhost`, no con `127.0.0.1`. |
| «Address already in use» o el puerto 8787 ocupado al correr `server:dev` | Ya hay otro `server:dev` abierto: usa ese, o ciérralo con `Ctrl + C` y vuelve a iniciar. |
| `server:dev` se cierra solo o deja de responder (`workerd`) | Ciérralo con `Ctrl + C` y vuelve a iniciarlo. Si el puerto sigue ocupado, termina `workerd.exe` en el Administrador de tareas. La base de datos local no se pierde. |
| «El puerto … ya está en uso» en las pruebas | Usa otro con `E2E_PORT`. |
| Las pruebas del sitio dicen que falta el navegador | `npx.cmd playwright install chromium`. |
| Wrangler recomienda instalar `cf` | Es un aviso de Cloudflare sobre otra herramienta. Este proyecto no la necesita. |

## Publicar en producción

Los comandos de esta sección cambian la cuenta real de Cloudflare: **no probados aquí**. Ejecútalos desde la carpeta principal del proyecto, con la cuenta que tiene el dominio (`npx.cmd wrangler login`), y no quites `--config server/wrangler.jsonc`: sin eso actúan sobre la página de mantenimiento.

**Plan de Cloudflare.** El plan gratuito de Workers da [10 ms de procesador por petición](https://developers.cloudflare.com/workers/platform/limits/) y [50 consultas a la base](https://developers.cloudflare.com/d1/platform/limits/). Revisar una contraseña a propósito cuesta procesador, así que podría pasarse de ese límite. Con Workers Paid son 30 segundos y 1000 consultas. No se midió en Cloudflare: decide el plan antes de abrir.

1. **Base de datos.** Crea la base:

   ```powershell
   npx.cmd wrangler d1 create solara --config server/wrangler.jsonc
   ```

   Copia el `database_id` que muestra en `server/wrangler.jsonc`, en lugar del que tiene solo ceros. Después crea las tablas y carga el catálogo:

   ```powershell
   npx.cmd wrangler d1 migrations apply solara --config server/wrangler.jsonc --remote
   node server/scripts/seed.mjs --remote
   ```

   Si la base ya tiene datos, haz un respaldo antes de cada migración (ver «Respaldo y reversión»).

2. **Archivos.** Crea el bucket y copia los videos **de muestra**:

   ```powershell
   npx.cmd wrangler r2 bucket create solara-files --config server/wrangler.jsonc
   node server/scripts/upload-videos.mjs --remote
   ```

   `upload-videos.mjs` copia solo los clips de `site/media/`, que son públicos en GitHub Pages. Los videos de pago se suben desde el panel → Cursos y clases, nunca por esa carpeta.

3. **Código de instalación** (opcional). Solo hace falta para crear el primer administrador con `POST /api/setup`. Wrangler pide el valor:

   ```powershell
   npx.cmd wrangler secret put SETUP_TOKEN --config server/wrangler.jsonc
   ```

4. **PayPal.** Déjalo apagado hasta cargar las claves reales de la cuenta. El sitio funciona sin él: los cursos se ven, pero no se pueden pagar. Para encenderlo, sigue «PayPal: qué falta para encenderlo».

5. **Publicar el Worker:**

   ```powershell
   npm.cmd run server:deploy
   ```

   Publica una copia de `site/` en la que cada script y estilo lleva su versión en la dirección: así el navegador los guarda y no vuelve a preguntar por ellos en cada página. Con `npm.cmd run server:deploy -- --dry-run` se arma todo sin publicar (esto sí se probó). Hasta hacer el paso «Dominio», el Worker no tiene ninguna dirección pública.

6. **Primer administrador.** Elige una de estas dos formas:

   - Desde la terminal:

     ```powershell
     node server/scripts/create-admin.mjs --email tu@correo.com --name "Tu nombre" --remote
     ```

   - Con el `SETUP_TOKEN`: una sola vez y ya con el dominio puesto, envía `POST /api/setup` con `{token, email, name, password}`. Deja de funcionar en cuanto existe un administrador.

7. **Dominio.** Hoy solarafieldschool.com apunta al Worker de mantenimiento. Cuando quieras abrir el sitio:
   1. Quita la ruta `custom_domain` de `../wrangler.jsonc` (o borra ese Worker).
   2. Agrega `"routes": [{ "pattern": "solarafieldschool.com", "custom_domain": true }]` a `server/wrangler.jsonc`.
   3. Vuelve a publicar los dos: `npx.cmd wrangler deploy` (mantenimiento) y `npm.cmd run server:deploy` (la aplicación).
   4. En el panel de Cloudflare, en el dominio, activa **SSL/TLS → Edge Certificates → Always Use HTTPS**. El servidor ya manda a `https` las páginas, la API y los medios; esto cubre también los estilos y los scripts, que no pasan por él.

   El dominio está en la cuenta de Cloudflare de Jeancarlo: el despliegue debe hacerse con esa cuenta o con acceso a ella.

8. **Correo saliente.** Ver la sección «Correo saliente» más abajo. Después de cargar la clave de Google en tu computadora, cárgala también en Cloudflare:

   ```powershell
   npm.cmd run server:google-key -- C:\ruta\a\la-clave.json --remote
   ```

   Si el envío falla, la persona ve la respuesta de siempre y el motivo queda en los registros del Worker (`[correo] No se pudo enviar…`). Sin la clave, la opción no aparece y el administrador genera el enlace desde «Personas».

9. **Antes de abrir al público, revisa:**
   - `APP_ENV` está en `"production"` (lo está por defecto). Así los pagos simulados no existen aunque `DEMO_PAYMENTS` quede activo.
   - En el panel, Ajustes del sitio: el correo de contacto, las cifras de la portada (desmarca «son de ejemplo» solo si son reales), la garantía y el número de clases de vista previa. Por defecto es 0: sin pagar no se ve ninguna clase. Si quieres una clase gratis de muestra, márcala como «Vista previa gratis» en el curso.
   - Los videos de pago se subieron desde el panel y ninguno está en `site/media/`: lo que esté en `site/` es público en GitHub Pages.
   - Se publicaron las condiciones de compra y la política de privacidad que menciona la página de pago.

## PayPal: qué falta para encenderlo

**Hoy está apagado a propósito: ya hay una cuenta de PayPal Business y funciona en modo de prueba; faltan las claves reales y publicar el sitio.** El código está completo. Sin claves, el sitio no cobra, y el panel → Ajustes del sitio lo muestra sin configurar.

1. **Crea la cuenta** de PayPal Business de la escuela en [paypal.com](https://www.paypal.com/business).
2. **Crea la app** en [developer.paypal.com](https://developer.paypal.com) → «Apps & Credentials». Ahí están el **Client ID** y el **Secret**, unos de prueba («Sandbox») y otros reales («Live»).
3. **Prueba en tu computadora** con las claves de **Sandbox**, que no mueven dinero real:

   ```powershell
   npm.cmd run server:paypal-keys
   ```

   Quedan en `server/.dev.vars`. Reinicia `server:dev` y paga un curso con una cuenta de prueba de PayPal. Si pones claves reales, el comando no las acepta.
4. **Carga las claves reales** («Live») en Cloudflare:

   ```powershell
   npm.cmd run server:paypal-keys -- --remote
   ```

   El comando:
   - pide el Client ID y el Secret, sin mostrar el Secret;
   - comprueba con PayPal que sirven y que son reales: las de prueba no las acepta, porque cualquiera se llevaría los cursos sin pagar;
   - crea en PayPal el aviso automático (webhook) a `https://solarafieldschool.com/api/paypal/webhook`, o completa el que haya, con sus 8 eventos;
   - guarda `PAYPAL_CLIENT_ID`, `PAYPAL_SECRET` y `PAYPAL_WEBHOOK_ID` como secretos;
   - pone `PAYPAL_ENV` en `"live"` en `server/wrangler.jsonc`.
5. **Publica.** Los pagos se encienden en ese momento:

   ```powershell
   npm.cmd run server:deploy
   ```

6. **Comprueba** con una compra real y reembólsala desde el panel. Guarda también el cambio de `server/wrangler.jsonc` en git: si se pierde, la siguiente publicación apaga los pagos.

El paso 3 se probó con PayPal Sandbox el 24 de diciembre de 2026: pago con tarjeta sin cuenta de PayPal, tarjeta rechazada y reembolso desde el panel. Los pasos 4 a 6 no se han probado; las reglas del comando sí tienen pruebas (`tests/unit/paypalKeys.test.mjs`). En Sandbox, con dirección de Costa Rica, funcionó la [tarjeta de prueba](https://developer.paypal.com/tools/sandbox/card-testing/) Mastercard; las Visa dieron rechazo.

**Qué falta, según el servidor.** `GET /api/admin/settings` lo dice en `paypal.missing`:

| Código | Qué significa |
| --- | --- |
| `client` | Falta el Client ID. |
| `secret` | Falta el Secret. |
| `live` | Hay claves, pero `PAYPAL_ENV` sigue en `sandbox`: en producción no se cobra con claves de prueba. |
| `webhook` | Falta el aviso automático. Se puede cobrar, pero no llegarían los cobros en revisión, los reembolsos ni las disputas hechos en PayPal. |

**Si PayPal no contesta al cobrar,** no se sabe si el cobro se hizo. Mientras tanto:

- el pedido queda pendiente con una nota para el equipo, y no se cancela solo;
- la persona no puede pagar otra vez los mismos cursos durante 10 minutos; después, si lo intenta, el servidor le pregunta primero a PayPal cómo quedó;
- la tarea diaria le pregunta a PayPal por los cobros que siguen sin respuesta (hasta 5 cada día) y da el acceso, cierra el pedido o lo deja en revisión.

Si PayPal no deja crear el aviso, el comando guarda lo demás y explica cómo crearlo a mano. Los 8 eventos son `PAYMENT.CAPTURE.COMPLETED`, `.PENDING`, `.DENIED`, `.DECLINED`, `.REFUNDED` y `.REVERSED`, y `CUSTOMER.DISPUTE.CREATED` y `.RESOLVED`.

**Pagar con tarjeta sin cuenta de PayPal** (consultado el 24 de diciembre de 2026):

- Hay que activar «Pago como usuario no registrado» («PayPal account optional») en la cuenta Business: Configuración de la cuenta → Pagos en sitio web → Preferencias del sitio web.
- Costa Rica está en la [lista de PayPal](https://developer.paypal.com/docs/archive/payments/guest-payments/supported-countries/), pero esa lista habla de sus botones antiguos. Falta confirmarlo con una compra real.
- PayPal puede pedir a algunas personas que inicien sesión o creen una cuenta, aunque la opción esté activa.
- Los campos de tarjeta dentro de la página (Expanded Checkout) [no están disponibles para Costa Rica](https://developer.paypal.com/expanded/eligibility).

**La página de pago** abre el formulario de la tarjeta al llegar, sin tocar ningún botón (SDK v6 de PayPal):

- `site/js/paypal-card.js` abre y cierra el formulario y la ventana de la cuenta de PayPal; `site/js/card-sheet.js` tiene los textos de cada estado; `site/js/pago.js` arma el pedido.
- El número de la tarjeta se escribe en un marco de PayPal: ni la página ni el servidor lo ven.
- Si cambian el carrito, el código, los créditos o los datos, el formulario se cierra y se abre otra vez con el total nuevo. Nunca hay dos abiertos.
- Al cerrarlo con la X, el pedido se cancela y sus créditos quedan libres.
- Lo elegido (código, créditos, datos cambiados) se guarda en la pestaña (`solara-checkout`) y sigue igual al recargar. Se borra al terminar o al cerrar la sesión.
- Si la sesión se cierra justo al confirmar, el pago queda pendiente en ese navegador y se confirma solo cuando vuelve a entrar la misma cuenta.
- Si el pedido se cerró sin cobrarse desde otra pestaña, `capture` responde 409 con el código `order_closed` y la página abre la tarjeta con el pedido nuevo.

**Si el banco rechaza la tarjeta,** no se cobra nada y el formulario se abre otra vez, con un pedido nuevo, para probar otra.

**La tarjeta se abre al llegar a la página de pago,** así que cada visita crea un pedido (`POST /api/checkout`):

- **Se reutiliza.** Con los mismos cursos, total, cupón, créditos, medio de pago y datos de quien compra, y menos de 2 horas, responde 200 con el mismo pedido y la misma orden de PayPal (`reused: true`). Si algo cambió, cancela el anterior y responde 201 con uno nuevo. `fresh: true` pide siempre uno nuevo.
- **Condiciones.** Si la cuenta ya aceptó las vigentes (`user.termsCurrent` en `/api/me`), `acceptTerms` no hace falta: el pedido guarda la versión y la fecha de la cuenta. Si no, es obligatorio.
- **Límite.** 60 órdenes nuevas de PayPal cada 15 minutos por persona. Reutilizar no cuenta.
- **En el panel.** Un pedido sin cobro dice «Sin terminar». No sale en «Últimos pedidos» ni en la lista de Pedidos sin filtros; se encuentra con ese estado o al buscar. No cuenta como venta ni impide borrar la cuenta o el curso (se borra con ellos).
- **Datos para PayPal.** Se mandan nombre, correo y país para no escribirlos dos veces (`payerOf` en `lib/paypal.js`). Si PayPal no los acepta, la orden se crea sin ellos.

**Para apagar los pagos otra vez,** pon `PAYPAL_ENV` en `"sandbox"` en `server/wrangler.jsonc` y vuelve a publicar.

## Respaldo y reversión

Los comandos con `--remote`, `time-travel` y `rollback` actúan sobre producción: **no probados aquí**. Sí se probó en una base local exportar, cargar la copia en una base vacía y revertir la migración 0012.

**Antes de cada migración o de un cambio grande,** guarda una copia fuera del proyecto:

```powershell
npx.cmd wrangler d1 export solara --remote --output C:\respaldos\solara-AAAA-MM-DD.sql --config server/wrangler.jsonc
```

- **Qué contiene:** todas las tablas, con sus datos y las migraciones aplicadas. Incluye nombres, correos, teléfonos, pedidos y contraseñas protegidas (nunca en texto): guárdala como información privada, nunca en git ni en `site/`.
- **Qué no contiene:** los videos, imágenes y archivos de R2, ni las claves secretas.
- **Hazla a una hora tranquila.** Mientras dura, [la base no atiende otras peticiones](https://developers.cloudflare.com/d1/best-practices/import-export-data/).
- **Para usarla,** cárgala en una base **vacía** con `npx.cmd wrangler d1 execute <base> --remote --file <copia.sql> --config server/wrangler.jsonc`. En la que ya tiene tablas falla.

**R2 no tiene copia.** Si se borra un video o un archivo desde el panel, no se recupera. Guarda los originales en otro lugar.

**Volver la base a un momento anterior (Time Travel).** D1 guarda su historia [7 días en el plan gratuito y 30 en el pagado](https://developers.cloudflare.com/d1/reference/time-travel/), sin configurar nada:

```powershell
npx.cmd wrangler d1 time-travel info solara --config server/wrangler.jsonc
npx.cmd wrangler d1 time-travel restore solara --timestamp 2026-12-22T18:00:00Z --config server/wrangler.jsonc
```

- `info` muestra la marca (bookmark) de este momento: anótala antes de restaurar.
- `restore` reemplaza la base entera. **Se pierden las cuentas, los pedidos y el avance posteriores a esa hora,** aunque PayPal sí haya cobrado. La hora va en UTC (Costa Rica + 6).
- Para deshacerlo, restaura con `--bookmark` y la marca que anotaste.

**Volver a una versión anterior del código:**

```powershell
npx.cmd wrangler deployments list --config server/wrangler.jsonc
npx.cmd wrangler rollback <version-id> --config server/wrangler.jsonc
```

Cambia solo el código y el sitio: [la base y los archivos quedan como están](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).

**Migración 0012** (`0012_indexes_and_details.sql`). Solo agrega índices y columnas con un valor por defecto; no cambia ni borra datos. Lo normal es volver a la versión anterior del código y dejar la base como está, porque lo agregado no le estorba. Quitarla solo hace falta para dejar la base idéntica a antes. **Se pierde lo guardado en esas columnas:** créditos usados en cada pedido, condiciones aceptadas al comprar, lo devuelto en reembolsos parciales, avisos a interesados, los datos para buscadores y las fuentes del blog, y qué cobros esperan respuesta de PayPal (espera a que no quede ninguno). Con el código anterior ya publicado y un respaldo hecho, guarda esto en un archivo y ejecútalo con `npx.cmd wrangler d1 execute solara --remote --file <archivo.sql> --config server/wrangler.jsonc`:

```sql
DROP INDEX idx_users_created;
DROP INDEX idx_users_referred_by;
DROP INDEX idx_orders_user_status;
DROP INDEX idx_orders_created;
DROP INDEX idx_orders_capture;
DROP INDEX idx_orders_coupon;
DROP INDEX idx_order_items_course;
DROP INDEX idx_enrollments_order;
DROP INDEX idx_feedback_user;
DROP INDEX idx_sessions_expires;
DROP INDEX idx_lessons_video;
ALTER TABLE orders DROP COLUMN credits_value_cents;
ALTER TABLE orders DROP COLUMN keep_access;
ALTER TABLE orders DROP COLUMN terms_version;
ALTER TABLE orders DROP COLUMN terms_accepted_at;
ALTER TABLE orders DROP COLUMN capturing_at;
ALTER TABLE orders DROP COLUMN refunded_cents;
ALTER TABLE courses DROP COLUMN lessons_version;
ALTER TABLE course_leads DROP COLUMN previous_contact;
ALTER TABLE course_leads DROP COLUMN marketing_opt_in;
ALTER TABLE course_leads DROP COLUMN notified_at;
ALTER TABLE posts DROP COLUMN seo_title_es;
ALTER TABLE posts DROP COLUMN seo_title_en;
ALTER TABLE posts DROP COLUMN seo_description_es;
ALTER TABLE posts DROP COLUMN seo_description_en;
ALTER TABLE posts DROP COLUMN image_alt_es;
ALTER TABLE posts DROP COLUMN image_alt_en;
ALTER TABLE posts DROP COLUMN sources;
DELETE FROM d1_migrations WHERE name = '0012_indexes_and_details.sql';
```

La última línea hace que `migrations apply` la vuelva a aplicar cuando haga falta.

**Textos del sitio.** El ajuste `texts` guarda los textos fijos cambiados en el panel. Cada uno se reconoce por su original en inglés (`data-en` del HTML), así que si se corrige el HTML hay que volver a editarlo en el panel. Los aplica `site/js/texts.js`.

**Migración 0013** (`0013_sent_mails.sql`). Solo crea la tabla de correos escritos en el panel. Para quitarla (se pierde ese historial): `DROP TABLE sent_mails; DELETE FROM d1_migrations WHERE name = '0013_sent_mails.sql';`.

**Migración 0014** (`0014_notifications.sql`). Solo agrega las notificaciones del campus y dos fechas de «ya avisado». Para quitarla (se pierden las notificaciones), primero la versión anterior del código y después:

```sql
DROP TABLE notification_recipients;
DROP TABLE notifications;
ALTER TABLE lessons DROP COLUMN announced_at;
ALTER TABLE courses DROP COLUMN open_notice_at;
DELETE FROM d1_migrations WHERE name = '0014_notifications.sql';
```

**Migración 0015** (`0015_chat.sql`). Solo agrega el chat del campus, las respuestas guardadas y la marca «Pasado a la administración» de los mensajes. Para quitarla (se pierden esas conversaciones), primero la versión anterior del sitio y después:

```sql
DROP TABLE chat_messages;
DROP TABLE chats;
DROP TABLE chat_presence;
DROP TABLE reply_templates;
DROP INDEX idx_audit_user;
ALTER TABLE feedback DROP COLUMN escalated_at;
DELETE FROM d1_migrations WHERE name = '0015_chat.sql';
```

**Migración 0016** (`0016_lesson_practice.sql`). Solo agrega los subtítulos, las preguntas de práctica y el idioma de cada video. El código anterior funciona con ella puesta, así que lo normal es dejarla. Para quitarla (se pierden los subtítulos, las preguntas y sus cuentas):

```sql
DROP TABLE lesson_questions;
DROP TABLE lesson_captions;
ALTER TABLE lessons DROP COLUMN video_language;
DELETE FROM d1_migrations WHERE name = '0016_lesson_practice.sql';
```

**Migración 0017** (`0017_team_desk.sql`). Solo agrega los pendientes, las notas del equipo, los relevos a la administración y la marca «Pasado a la administración» de las conversaciones. Los mensajes que ya estaban pasados conservan su marca. Para quitarla (se pierden esos pendientes, notas y relevos), primero la versión anterior del código y después:

```sql
DROP TABLE team_handoffs;
DROP TABLE team_notes;
DROP TABLE team_tasks;
ALTER TABLE chats DROP COLUMN escalated_at;
DELETE FROM d1_migrations WHERE name = '0017_team_desk.sql';
```

**Migración 0018** (`0018_scheduled_notices.sql`). Solo agrega los avisos programados y, en las notificaciones, a qué parte del curso se enviaron. El código anterior funciona con ella puesta. Para quitarla (se pierden los avisos que todavía no salieron; los enviados se conservan):

```sql
DROP TABLE scheduled_notices;
DROP INDEX idx_notifications_reminders;
ALTER TABLE notifications DROP COLUMN idle_days;
ALTER TABLE notifications DROP COLUMN segment;
DELETE FROM d1_migrations WHERE name = '0018_scheduled_notices.sql';
```

**Migración 0019** (`0019_reviews.sql`). Solo agrega las opiniones de cursos con su permiso y su firma. Para quitarla (se pierden los permisos y lo publicado; los mensajes con cada opinión se quedan), primero la versión anterior del código y después:

```sql
DROP TABLE course_reviews;
DELETE FROM d1_migrations WHERE name = '0019_reviews.sql';
```

**Migración 0020** (`0020_course_work.sql`). Solo agrega las tareas de los cursos y sus entregas. Para quitarla (se borran las tareas, sus avisos en el campus y todo lo entregado: respalda antes la base y la carpeta `submissions/` de R2), primero la versión anterior del código y después:

```sql
DELETE FROM notifications WHERE kind = 'assignment' OR kind LIKE 'assignment\_%' ESCAPE '\';
DROP TRIGGER submission_files_trash;
DROP TABLE submission_files;
DROP TABLE submissions;
DROP TABLE assignments;
DROP TABLE file_trash;
DELETE FROM d1_migrations WHERE name = '0020_course_work.sql';
```

Al final, borra de R2 lo que empiece por `submissions/`.

**Migración 0021** (`0021_calls.sql`). Solo agrega el horario del equipo y las llamadas. Para quitarla (se pierden el horario y todas las llamadas, también las confirmadas), primero la versión anterior del código y después:

```sql
DELETE FROM notifications WHERE kind LIKE 'call\_%' ESCAPE '\';
DROP TABLE calls;
DROP TABLE call_hours;
DELETE FROM d1_migrations WHERE name = '0021_calls.sql';
```

**Migración 0022** (`0022_team_decisions.sql`). Agrega el boletín, los programas pedidos, las notas de una persona, los archivos del chat, los correos automáticos ya enviados, el borrador y el ejercicio de cada clase, y a nombre de quién sale un aviso. También pasa a seis los temas del blog. Lo más seguro para deshacerla es volver al respaldo de antes. Sin respaldo, primero la versión anterior del código y después (se pierde todo lo escrito en esas tablas):

```sql
DELETE FROM lessons WHERE status = 'draft'; -- o publícalas antes: la versión anterior mostraría los borradores
DELETE FROM chat_files; -- sus claves pasan a file_trash
DROP TABLE chat_files; DROP TABLE person_notes; DROP TABLE notice_mails; DROP TABLE syllabus_requests; DROP TABLE subscribers;
ALTER TABLE lessons DROP COLUMN status; ALTER TABLE lessons DROP COLUMN exercise_es; ALTER TABLE lessons DROP COLUMN exercise_en;
ALTER TABLE notifications DROP COLUMN sender_name; ALTER TABLE scheduled_notices DROP COLUMN sender_name;
DELETE FROM d1_migrations WHERE name = '0022_team_decisions.sql';
```

Los temas del blog y las respuestas de los cuestionarios se quedan como están: la versión anterior los lee igual, salvo los artículos con un tema nuevo.

**Migración 0023** (`0023_newsletter_issues.sql`). Agrega los envíos del boletín y a quién le salió cada uno. No cambia lo que ya había. Para deshacerla, primero la versión anterior del Worker y después:

```sql
DROP TABLE newsletter_sends; DROP TABLE newsletter_issues;
DELETE FROM settings WHERE key = 'newsletterAuto';
DELETE FROM d1_migrations WHERE name = '0023_newsletter_issues.sql';
```

**Migración 0024** (`0024_organizations.sql`). Agrega las organizaciones, su equipo y sus invitaciones. No cambia lo que ya había. Para deshacerla (se pierden los equipos, no las cuentas), primero la versión anterior del Worker y después:

```sql
DROP TABLE organization_invitations; DROP TABLE organization_members; DROP TABLE organizations;
DELETE FROM d1_migrations WHERE name = '0024_organizations.sql';
```

**Migración 0025** (`0025_organization_courses.sql`). Agrega la ruta de cada organización, sus asignaciones, la columna `enrollments.organization_id` y la vista `open_enrollments`. Para deshacerla (se quitan los accesos que daban las organizaciones; el avance y los certificados quedan), antes que la 0024, primero la versión anterior del Worker y después:

```sql
DELETE FROM enrollments WHERE organization_id IS NOT NULL;
DROP VIEW open_enrollments; DROP INDEX idx_enrollments_organization; ALTER TABLE enrollments DROP COLUMN organization_id;
DROP TABLE organization_assignments; DROP TABLE organization_courses;
DELETE FROM d1_migrations WHERE name = '0025_organization_courses.sql';
```

**Migración 0026** (`0026_invitation_links.sql`). Guarda el enlace de cada invitación sin usar para poder copiarlo otra vez en el panel; se borra al aceptarla. Para deshacerla, primero la versión anterior del Worker y después:

```sql
ALTER TABLE organization_invitations DROP COLUMN token;
DELETE FROM d1_migrations WHERE name = '0026_invitation_links.sql';
```

**Migración 0047** (`0047_manual_files.sql`). Los manuales de una organización guardan su archivo (en R2, `manuals/<organización>/`) y el día en que se publican; un disparador deja el archivo por borrar cuando se borra el manual. Para deshacerla: primero la versión anterior del Worker; después `DELETE FROM organization_manuals WHERE file_key IS NOT NULL` (la versión anterior solo abre enlaces), `DROP TRIGGER organization_manuals_trash` y quita `file_key`, `file_name`, `file_type`, `file_size` y `publish_on` con `ALTER TABLE … DROP COLUMN`.

**Migración 0046** (`0046_team_calendar.sql`). Agrega a `organization_tasks` el tipo, la hora, el detalle, el enlace y si es privada. Para deshacerla: primero la versión anterior del Worker; después borra lo que no es tarea y lo privado, que la versión anterior mostraría a todo el equipo (`DELETE FROM organization_tasks WHERE kind != 'task' OR private = 1`), y quita `kind`, `starts_at`, `ends_at`, `detail`, `link` y `private` con `ALTER TABLE … DROP COLUMN`.

**Migración 0045** (`0045_course_windows.sql`). Agrega `opens_on` a `organization_courses` y rehace la vista `open_enrollments` para respetarlos. Para deshacerla: primero la versión anterior del Worker; después `DROP VIEW open_enrollments`, vuelve a crearla con el texto de la migración anterior que la define, `ALTER TABLE organization_courses DROP COLUMN opens_on` y `DELETE FROM d1_migrations WHERE name = '0045_course_windows.sql';`.

**Migración 0044** (`0044_team_talk.sql`). Crea `organization_messages`, `organization_ideas`, `organization_idea_comments` y `organization_talk_reads` (chat del equipo y lluvia de ideas). La versión anterior del Worker no las usa. Deshacerla borra lo escrito: primero la versión anterior y después `DROP TABLE` de `organization_talk_reads`, `organization_idea_comments`, `organization_ideas` y `organization_messages`, y `DELETE FROM d1_migrations WHERE name = '0044_team_talk.sql';`.

**Migración 0042** (`0042_prospects_goals.sql`). Crea `prospects` (Organizaciones → Interesadas) e `income_goals` (Pedidos → Metas del mes). La versión anterior del Worker no las usa.

**Migración 0041** (`0041_path_records_surveys.sql`). Agrega a `paths` su evaluación final y crea `path_records` (constancias de competencias, con folio) y `course_surveys` (encuesta al terminar un curso). Las constancias ya emitidas dejan de poder verificarse si se vuelve a la versión anterior del Worker.

**Migración 0040** (`0040_competencies_rubric.sql`). Agrega competencias a los cursos y rúbrica a las tareas. Una entrega guarda en `marks` la copia de la rúbrica con la que se calificó.

**Migración 0039** (`0039_source_library.sql`). Crea `sources` (biblioteca de fuentes del blog) y `post_performance` (datos de Search Console por mes).

**Migración 0038** (`0038_editorial.sql`). Agrega la ficha editorial a los artículos. Para publicar se piden palabra clave, fuentes, evidencia, textos para buscadores y aprobación (`site/js/editorial-rules.js`). Lo ya publicado sigue publicado.

**Migración 0037** (`0037_syllabus_details.sql`). Agrega teléfono, profesión y grado de interés a quien pide un programa. Las columnas pueden quedarse: la versión anterior del Worker no las usa.

**Migración 0036** (`0036_access_period.sql`). Los cursos comprados abren sus clases 12 meses (`site/js/access-period.js`) y se extienden por el 30 % del precio vigente. Solo agrega columnas y rehace la vista `open_enrollments`. La versión anterior del Worker funciona con ella, pero respeta el vencimiento; para quitarlo, vuelve a crear la vista como está en la 0025.

**Migración 0035** (`0035_team_growth.sql`). Agrega puestos, sedes, metas, manuales, seguimiento, pagos y suscripciones, y columnas en las tablas de organizaciones. No cambia lo que ya había. Deshacerla borra esos datos, también los pagos anotados: primero descarga los recibos. Las columnas nuevas pueden quedarse; la versión anterior del Worker no las usa.

**Migración 0034** (`0034_chat_advisors.sql`). Agrega los asesores por turnos del chat de las organizaciones. Para deshacerla, primero la versión anterior del Worker y después, antes que la 0033:

```sql
ALTER TABLE chat_messages DROP COLUMN advisor;
DROP TABLE chat_visits;
DELETE FROM d1_migrations WHERE name = '0034_chat_advisors.sql';
```

**Migración 0033** (`0033_guardian_consent.sql`). Agrega el permiso de 16 y 17 años. Para deshacerla se pierden los permisos firmados, y las cuentas de menores quedarían sin control: antes hay que desactivarlas. Primero la versión anterior del Worker y después, antes que la 0032:

```sql
DROP TABLE organization_consents;
ALTER TABLE organization_members DROP COLUMN waiting;
ALTER TABLE organizations DROP COLUMN minors;
ALTER TABLE users DROP COLUMN adult_on;
DELETE FROM d1_migrations WHERE name = '0033_guardian_consent.sql';
```

**Migración 0032** (`0032_team_in_person.sql`). Agrega quién marca cada cosa de la lista. Para deshacerla, primero la versión anterior del Worker y después, antes que la 0031:

```sql
ALTER TABLE organization_task_marks DROP COLUMN marked_by;
ALTER TABLE organization_tasks DROP COLUMN checked_by;
DELETE FROM d1_migrations WHERE name = '0032_team_in_person.sql';
```

**Migración 0031** (`0031_team_advice.sql`). Agrega la asesoría. Para deshacerla se pierden las consultas; primero la versión anterior del Worker y después, antes que la 0030:

```sql
DROP TABLE organization_case_messages;
DROP TABLE organization_cases;
ALTER TABLE organizations DROP COLUMN support_minutes;
DELETE FROM d1_migrations WHERE name = '0031_team_advice.sql';
```

**Migración 0030** (`0030_team_checklist.sql`). Agrega la lista de preparación del equipo. Para deshacerla se pierden esa lista y sus marcas; primero la versión anterior del Worker y después, antes que la 0029:

```sql
DROP TABLE organization_task_marks;
DROP TABLE organization_tasks;
DELETE FROM d1_migrations WHERE name = '0030_team_checklist.sql';
```

**Migración 0029** (`0029_team_extensions.sql`). Agrega la fecha propia de una persona en un curso asignado. Para deshacerla se pierden esas fechas (vuelve a valer la del curso); primero la versión anterior del Worker y después, antes que la 0028:

```sql
ALTER TABLE organization_assignments DROP COLUMN due_on;
DELETE FROM d1_migrations WHERE name = '0029_team_extensions.sql';
```

**Migración 0028** (`0028_team_requests.sql`). Agrega los pedidos de ayuda del equipo. Para deshacerla se pierden esos pedidos y sus respuestas; primero la versión anterior del Worker y después, antes que la 0027:

```sql
DROP TABLE organization_requests;
DELETE FROM d1_migrations WHERE name = '0028_team_requests.sql';
```

**Migración 0027** (`0027_team_life.sql`). Agrega el inicio de temporada, los grupos, los avisos al equipo con «Enterado» y el registro de lo que cada persona hizo. Para deshacerla se pierden esos avisos y ese registro (el avance y los certificados quedan); primero la versión anterior del Worker y después, antes que la 0026:

```sql
DROP TABLE organization_records;
DROP TABLE organization_note_reads;
DROP TABLE organization_notes;
ALTER TABLE organization_members DROP COLUMN team_group;
ALTER TABLE organizations DROP COLUMN season_on;
DELETE FROM d1_migrations WHERE name = '0027_team_life.sql';
```

## Boletín

En el panel → Interesados → Boletín (solo administración) se ve quién está suscrito, se le escribe a todos o a quienes les interesa un tema, y se enciende o apaga el aviso de artículos nuevos (`services/NewsletterService.js`).

- **Artículo nuevo.** Encendido por defecto. Sale 10 minutos después de publicarse, una sola vez, y también cuando llega la fecha de uno programado. Los de hace más de dos días no se avisan.
- **Envío.** Por tandas de hasta 40, después de cada cambio y cada 15 minutos (el segundo cron de `wrangler.jsonc`). Siempre deja 100 correos libres del límite diario; lo que no cabe sale al día siguiente, hasta por una semana. Lo que falla se intenta tres veces.
- **Suscripción y baja.** Al suscribirse llega un correo de confirmación. Todos los correos llevan un enlace a `/blog?unsubscribe=…`, que se confirma con un botón y no pide cuenta. Con la sesión abierta, el blog muestra el correo suscrito y un botón para quitarlo.
- **En `development`** no sale nada, igual que los demás correos automáticos.

## Correos automáticos

Salen por correo, además del campus, cuatro avisos: compra, apertura de un curso, llamada confirmada y certificado (`services/NoticeMailService.js`). Se envían después de cada cambio y en la tarea diaria, uno por persona, y lo que falla se reintenta durante dos días. Siempre dejan 50 correos libres del límite diario. En `development` están apagados; la variable `AUTO_MAILS` los enciende o los apaga.

## Correo saliente

**Correos desde el panel.** El administrador escribe desde «Correos», responde en «Mensajes», avisa en «Interesados» y escribe desde la ficha de una persona. Usan el mismo servicio y límite que el resto del correo, uno por destinatario, y quedan en `sent_mails` con su texto. Las respuestas llegan a la bandeja de `MAIL_FROM` en Gmail: el permiso actual (`gmail.send`) solo envía y no lee.

Los correos (por ahora, el enlace de «¿Olvidaste tu contraseña?») salen desde **info@solarafieldschool.com** con el Gmail de Google Workspace. El servidor usa una **cuenta de servicio** de Google con un solo permiso, `gmail.send`: puede enviar como info@, pero no leer el correo ni entrar a la cuenta. El código está en `src/lib/mail.js`, y `MAIL_PROVIDER` y `MAIL_FROM` están en `wrangler.jsonc`.

**Pasos en Google** (una sola vez; los hace quien administra Google Workspace):

1. **Proyecto.** En [console.cloud.google.com](https://console.cloud.google.com), entra con info@ (o con la cuenta administradora) y crea un proyecto, por ejemplo «Solara correo».
2. **API de Gmail.** En «APIs y servicios» → «Biblioteca», busca **Gmail API** y actívala.
3. **Cuenta de servicio.** En «IAM y administración» → «Cuentas de servicio» → «Crear cuenta de servicio», ponle de nombre «solara-correo». No le des roles.
4. **Clave.** Abre la cuenta de servicio → «Claves» → «Agregar clave» → «Crear clave nueva» → **JSON**. Se descarga un archivo. Trátalo como una contraseña: no lo subas a git ni lo mandes por chat.
   - Si Google dice que la creación de claves está deshabilitada, es la política de la organización `iam.disableServiceAccountKeyCreation`. El administrador puede desactivarla para este proyecto en «IAM y administración» → «Políticas de la organización».
5. **Permiso de enviar.** Copia el **ID de cliente** de la cuenta de servicio (un número largo, en «Detalles»). En [admin.google.com](https://admin.google.com) → «Seguridad» → «Acceso y control de datos» → «Controles de API» → **«Delegación de todo el dominio»** → «Agregar nueva»:
   - ID de cliente: el número copiado.
   - Permisos de OAuth: `https://www.googleapis.com/auth/gmail.send`

   Puede tardar unos minutos en aplicarse.

**Cargar la clave:**

```powershell
npm.cmd run server:google-key -- C:\ruta\a\la-clave.json
```

Ese comando la guarda en `server/.dev.vars` (tu computadora). Con `--remote`, la guarda como secreto en Cloudflare (producción). Después de cargarla, **borra el archivo descargado**.

**Probar:** reinicia `npm.cmd run server:dev`, pide «¿Olvidaste tu contraseña?» con una cuenta local que tenga un correo real tuyo y revisa la bandeja. Si no llega, la terminal muestra el motivo:

- `GOOGLE_AUTH_FAILED … unauthorized_client`: falta el paso 5 (o todavía no se aplicó).
- `invalid_grant`: `MAIL_FROM` no es un usuario de Google Workspace, o la clave es de otro proyecto.
- `GMAIL_SEND_FAILED`: Google rechazó el correo; el detalle viene en el mensaje.

**Cuántos correos quedan hoy.** En el panel, «Resumen» muestra a la administración «Correos enviados (24 h): X de 2.000» y cuántos quedan. El recuadro se pone rojo cuando queda menos del 10 %. Cada envío se guarda en la tabla `mail_log` (tipo de correo, servicio y si salió; nunca el destinatario) y se borra a los 90 días. El límite de Gmail es de unos 2.000 correos en 24 horas por cuenta, contando también los que envías a mano desde info@. Si tu plan tiene otro, ponlo en la variable `MAIL_DAILY_LIMIT`. Después de actualizar el código, aplica la tabla nueva con `npm.cmd run server:migrate` (o con `--remote` en producción).

**Alternativa: Cloudflare Email Service.** Con `MAIL_PROVIDER: "cloudflare"` el correo sale por el binding `send_email`, sin claves. El dominio ya está activado en «Email Sending», pero con el plan gratuito de Workers solo llega a direcciones verificadas de la cuenta; para enviar a cualquiera hace falta Workers Paid.

## Cómo funciona la seguridad

- **Contraseñas.** Se guardan con PBKDF2-SHA256, 100 000 iteraciones y sal aleatoria. Nunca se guardan en texto.
- **Contraseñas desde el panel.** Una persona administradora puede poner la de otra sin enviar un enlace: al crear la cuenta, en la tarjeta «Contraseña» de su ficha (`PUT /api/admin/users/:id/password`) o al darle un rol del equipo, en el mismo «Guardar».
  - Sigue las mismas reglas que en el campus. Se cierran las sesiones de esa persona, dejan de servir sus enlaces pendientes y se olvidan sus intentos fallidos. Un estudiante recibe un aviso en su campana.
  - El registro anota `user.password` con quién y a quién. La contraseña no aparece en el registro, en las respuestas ni en los correos.
  - La propia se cambia siempre con la contraseña actual, en **Mi cuenta** (el recuadro con el nombre, en el menú del panel). La ruta de otras personas responde 403 si se usa con la cuenta de quien pregunta.
  - «Generar» arma cuatro palabras cortas y cuatro cifras con el azar criptográfico del navegador (`site/admin/core/passphrase.js`). El enlace para que la persona elija la suya se conserva como segunda opción.
- **Sesiones.**
  - La sesión es una cookie `HttpOnly`, `Secure` y `SameSite=Lax` (`__Host-solara_session`). La base de datos guarda solo el hash del token. Vence a los 30 días.
  - Al cambiar la contraseña, el rol o el estado de una cuenta, se cierran sus sesiones.
  - Cada persona ve dónde tiene abierta su cuenta y puede cerrar una sesión o todas las demás (`/api/me/sessions`). Solo ve las suyas, con el navegador y el sistema aproximados; nunca el token ni la dirección IP.
- **Límites de intentos.** Se cuentan cada 15 minutos (`takeAttempt` en `src/lib/auth.js`). «Red» es la conexión de donde llega la petición: un aula completa suele compartirla.
  - Acceso: 8 fallidos por correo y red, 60 por red, y 50 por correo desde redes donde esa cuenta no tiene una sesión.
  - Cuentas nuevas: 150 por red, y 8 intentos por red con correos que ya tienen cuenta.
  - Enlace para recuperar la contraseña: 8 por correo y 60 por red.
  - Cupones, becas y cambio de contraseña: 8 fallidos.
  - «Escríbenos» y «Avísame»: 8 envíos por red.
  - Chat del campus: 60 mensajes por cuenta.
  - Práctica de las clases: 300 respuestas por cuenta. Tareas: 30 entregas y 60 archivos subidos por cuenta.
  - Notificaciones del equipo: 20 envíos por cuenta. Preguntar a cuántas personas llega no cuenta.
- **Peticiones desde otros sitios.** Todo cambio exige el mismo origen y la cabecera `X-Solara`, que un formulario de otro sitio no puede enviar.
- **Política de contenido.** Solo se ejecutan scripts propios y de PayPal. No se permiten scripts en línea.
- **Cabeceras.** El Worker las pone en la API, los medios y las páginas (`securityHeaders` en `src/lib/http.js`). Los estilos, scripts, íconos y fuentes los entrega Cloudflare sin pasar por el Worker, y sus cabeceras están en `site/_headers`. Si cambias unas, cambia las otras: una prueba revisa que coincidan.
- **Solo https.** En producción, una dirección con `http://` se abre en `https://`, y los datos enviados por `http://` se rechazan.
- **Guías de las clases.** En el catálogo público las de pago vienen vacías. A quien tiene el curso le llegan con su cuenta (`GET /api/me` → `guides`).
- **Precios.**
  - El navegador nunca envía el precio.
  - El servidor arma el pedido con los precios de la base de datos, valida el cupón y comprueba que PayPal cobró exactamente ese total antes de dar acceso.
  - No se puede comprar dos veces el mismo curso.
- **Videos.** Cada petición de video revisa la sesión y la matrícula. Las clases pagadas se entregan con `Cache-Control: private`.
- **Subidas.** Las imágenes se revisan por su contenido, no por la extensión. Los videos se suben por partes a R2 (hasta 5 GB) y solo los sube personal autorizado. Al terminar se leen sus primeros bytes: si no es un MP4, se borra y la clase sigue con el video que tenía.
- **Protecciones del panel.** Ningún administrador puede quitarse su propio rol, y siempre queda al menos un administrador activo.
- **Datos que no se borran.**
  - Los cursos con ventas, estudiantes o tareas entregadas se archivan en lugar de borrarse.
  - Las cuentas con pedidos se desactivan en lugar de borrarse.
  - Los cupones ya usados se desactivan en lugar de borrarse.
- **Registro.** Cada cambio del panel queda en el registro de cambios (`audit_log`).
- **Limpieza y avisos.** Una tarea diaria (00:10 de Costa Rica) borra las sesiones vencidas, los intentos viejos y las notificaciones de hace más de 12 meses, cancela los pedidos abandonados y le pregunta a PayPal por los cobros sin respuesta. También avisa en el campus cuando abre un curso, hay clases nuevas o una tarea vence al día siguiente, y termina de borrar los archivos de entregas que ya nadie usa.

## Pendiente (fuera de este servidor)

- **Clave de Google para el correo**: el código ya envía el enlace de «¿Olvidaste tu contraseña?» desde info@ con Gmail. Faltan los pasos en Google y cargar la clave (sección «Correo saliente»).
- **Correo de confirmación de compra**: usar el mismo `sendMail` con una vista nueva en `src/views/mail/`.
- **Pagos con PayPal**: falta la cuenta oficial (ver «PayPal: qué falta para encenderlo»).
- **Inicio con Microsoft y Apple**: faltan sus claves (ver «Microsoft y Apple: qué falta»).
- **Aviso a los interesados**: cuando un curso ya se puede comprar, el panel dice a quién falta avisar, pero el sitio todavía no envía ese correo.
