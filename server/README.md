# Servidor de Solara (sitio + base de datos + panel de administración)

Un Worker de Cloudflare que entrega el sitio de `site/` y agrega lo que un sitio estático no puede hacer:

- **Cuentas reales**: registro, acceso, sesiones y cambio de contraseña.
- **Pagos con PayPal**: el servidor calcula el total y valida el cupón. Solo da acceso cuando PayPal confirma el cobro.
- **Videos protegidos**: `/media/<curso>-<n>.mp4` se entrega solo a quien tiene acceso a esa clase.
- **Progreso del campus**: queda guardado en la cuenta y se ve en cualquier dispositivo.
- **Mensajes de «Escríbenos»**: llegan al panel.
- **Panel de administración en `/admin`**: cursos, clases, videos, imágenes, escuelas, rutas, personas, pedidos, reembolsos, cupones, mensajes, ajustes del sitio, registro de cambios, exportación a CSV y descarga de ingresos en Excel (Pedidos → «Descargar ingresos (Excel)»: resumen por mes, por curso y detalle de pagos; el archivo se arma en el navegador con `/api/admin/income`, solo para administradores).

Es un Worker **distinto** del de mantenimiento (`../wrangler.jsonc`, que hoy responde en solarafieldschool.com), así que trabajar aquí no cambia el sitio publicado.

Sin el servidor, por ejemplo en GitHub Pages, `site/` sigue funcionando igual que antes, en modo demostración.

## Piezas

| Pieza | Dónde |
| --- | --- |
| Base de datos (Cloudflare D1, SQLite) | `migrations/` (`0001_init.sql`, `0002_mail_log.sql`, `0003_posts.sql` para el blog) |
| Archivos subidos: videos e imágenes (Cloudflare R2) | bucket `solara-files` |
| API | `src/` (ver «Arquitectura») |
| Panel | `site/admin.html`, `site/css/admin.css` y `site/admin/` (ver «Panel en MVC») |
| Conexión del sitio con la API | `site/js/backend.js`, llamado desde `site/js/data.js` |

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
| Infraestructura | `src/lib/` | Respuestas y errores, sesiones, contraseñas, PayPal, correo, entrega por partes y registro de cambios. | — |
| Vista | `site/` (el panel en `site/admin/`) | Muestra lo que entrega la API. | Ocultar un botón nunca reemplaza el permiso del servidor. |
| Correos | `src/views/mail/` | Asunto, texto y HTML de cada correo, en el idioma de la cuenta. Todo texto se escapa. | No envían: eso lo hace `src/lib/mail.js`. |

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
| Modelo | `models/` (`api.js`, `catalog.js`, `people.js`, `sales.js`, `site.js`) | Todas las llamadas a la API, una función por operación. | No arma HTML. |
| Vista | `views/` (una por sección) | Funciones que reciben datos y devuelven HTML. Todo texto se escapa. | No llaman a la API ni manejan eventos. |
| Controlador | `controllers/` (uno por sección) | Pide datos al modelo, muestra la vista y responde a los botones y formularios. | No escribe HTML largo ni URLs de la API. |
| Compartido | `core/` | Formato de dinero y fechas, campos de formulario, ventanas, avisos y estado de la sesión. | — |
| Arranque | `app.js` | Acceso, menú y rutas: cada sección (`#/cursos`, `#/personas`…) va a su controlador. | — |

Las vistas no dependen del navegador, así que se prueban con `npm.cmd run test:admin` (`tests/admin/`).

**En la versión de demostración** (GitHub Pages, sin servidor), `models/api.js` no usa la red: las mismas llamadas las responde `models/demo/`.

- `store.js` tiene los datos de ejemplo, armados a partir de `site/js/data.js` y guardados solo en el navegador.
- `server.js` atiende las mismas rutas con los mismos permisos por rol.
- Los controladores y las vistas no cambian.
- En desarrollo y producción esa carpeta nunca se carga.

### Roles

| Rol | Qué puede hacer |
| --- | --- |
| **admin** | Todo. |
| **editor** (colaborador) | Catálogo (cursos, clases, videos, imágenes, escuelas y rutas), blog y mensajes. No cambia precios ni marca clases como vista previa gratis. En el blog solo borra sus propios artículos. No ve ventas, personas ni ajustes. |
| **student** | Su propio campus. |

### Estados de venta de un curso

| En el panel | Qué ve la persona | Se puede comprar |
| --- | --- | --- |
| **Próximamente** | Sin precio; fecha estimada si la hay; botón «Avísame». | No. Deja nombre, correo y, si quiere, teléfono (sin cuenta). Van a «Interesados» (solo administrador), con descarga en Excel y CSV. |
| **Early Bird** | Precio anticipado, el regular tachado y la fecha de lanzamiento; botón «Reservar». | Sí, al precio anticipado. Las clases se abren solas el día del lanzamiento. |
| **Disponible** | Precio regular; botón «Comprar ahora». | Sí, con acceso inmediato. |

Early Bird tiene una sola fecha, la de lanzamiento. El precio anticipado vale hasta ese día, incluido; al día siguiente vuelve el regular. Las fechas son días de Costa Rica. En la base se guarda como `coming_soon` con `early_price_cents` y `launch_date` (migración 0004). La regla está en `src/lib/courseSale.js` y su copia para el navegador en `site/js/course-sale.js`. Las promociones se hacen con cupones.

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
  1. `GET /api/auth/oauth/<servicio>?volver=…` guarda un «state» de un solo uso (10 minutos) en `oauth_states` y en una cookie temporal (`solara_oauth`), y lleva al servicio.
  2. El servicio vuelve a `/api/auth/oauth/<servicio>/callback`. Apple lo hace con un formulario (POST) desde su sitio; por eso esa ruta está en `CROSS_ORIGIN_ALLOWED`.
  3. El servidor cambia el código por el id_token directamente con el servicio. Revisa emisor, destinatario, vencimiento, nonce y la cookie, y abre la sesión.
- **Cuentas.**
  - La primera vez se crea la cuenta sin contraseña (`disabled$…`). Se puede elegir una después con «¿Olvidaste tu contraseña?».
  - Si ya hay una cuenta con ese correo, se une solo si el servicio verificó el correo.
  - Cada servicio queda en `user_identities`, y la ficha del panel muestra «Cómo entra».
- **Completa tus datos.**
  - Si a una persona estudiante le falta nombre, país, la confirmación de mayoría de edad o aceptar las condiciones vigentes (`missingDetails` en `AccountService`), `/api/me` lo dice en `user.missing`.
  - En ese caso el sitio la lleva a `login.html#completar` antes del campus, la clase o el pago, y guarda con `PUT /api/me/details`.
  - El equipo no pasa por este paso.
- **Activar un servicio.** Un servicio aparece activo en el sitio (`quickSignIn` en `/api/site-data`) solo cuando tiene todas sus claves; si no, sale como «Próximamente». La dirección de regreso que se registra en cada servicio es `https://solarafieldschool.com/api/auth/oauth/<servicio>/callback`.
  - **Google** (Google Cloud Console → «Google Auth Platform», antes «Pantalla de consentimiento de OAuth»):
    1. Público **Externo** (con «Interno» solo podrían entrar cuentas de @solarafieldschool.com). Nombre «Solara Field School», correo de asistencia info@.
    2. «Desarrollo de la marca»: página principal, `/privacidad.html` y `/condiciones.html` del dominio, y `solarafieldschool.com` como dominio autorizado.
    3. «Clientes» → «Crear cliente», tipo **Aplicación web**, con estas direcciones de regreso:
       - `http://localhost:8787/api/auth/oauth/google/callback`
       - `https://solarafieldschool.com/api/auth/oauth/google/callback`
    4. Al crearlo, **descarga el JSON** (Google muestra la clave secreta solo en ese momento) y cárgalo; después borra el archivo:
       - En tu computadora: `npm.cmd run server:oauth-keys -- google C:\ruta\client_secret_….json`
       - En Cloudflare: lo mismo con `--remote` (guarda `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` como secretos).
    5. Mientras «Público» diga «Prueba», solo entran los usuarios de prueba que agregues ahí. Para abrirlo a todos: «Publicar app». Con solo nombre, correo y foto de perfil no hace falta la revisión de Google, mientras no subas un logo (el logo sí la pide).
  - **Microsoft** (Microsoft Entra → Registros de aplicaciones; cuentas de cualquier organización y cuentas personales; plataforma «Web»):
    - `MICROSOFT_CLIENT_ID`
    - `MICROSOFT_CLIENT_SECRET`
    - Se cargan con `npm.cmd run server:oauth-keys -- microsoft` (pregunta el ID y la clave; `--remote` para Cloudflare).
  - **Apple** (necesita la cuenta pagada de Apple Developer; un «Services ID» con «Sign in with Apple», el dominio verificado y una llave .p8):
    - `APPLE_CLIENT_ID` (el Services ID)
    - `APPLE_TEAM_ID`
    - `APPLE_KEY_ID`
    - `APPLE_PRIVATE_KEY` (el contenido del .p8)
    - Apple no acepta `localhost`; se prueba en el dominio.
  - En tu computadora, Google y Microsoft se prueban poniendo las claves en `server/.dev.vars` y registrando `http://localhost:8787/api/auth/oauth/<servicio>/callback`.

### Certificados con folio y LinkedIn

Migración 0011, `src/models/Certificate.js` y `src/services/CertificateService.js`.

- **Emisión.** Al guardar el progreso del campus, el servidor emite un certificado por cada curso con acceso y todas sus clases completadas.
  - Guarda el nombre de la cuenta y el título del curso tal como estaban ese día.
  - El folio tiene la forma `SFS-XXXX-XXXX`, al azar y sin caracteres que se confunden.
  - También se emiten al cargar `GET /api/me/certificates`, por ejemplo para cursos terminados antes de que hubiera folios.
- **Verificación pública.**
  - `GET /api/certificates/:folio` y la página `certificado.html?folio=…` muestran solo lo impreso: nombre, curso, clases, fecha y si es válido.
  - Esa página es el «enlace de la credencial» que se manda a LinkedIn.
  - Si la cuenta se borra, el certificado también.
- **Panel.** En **Personas → ficha → Certificados** se anula un certificado o se vuelve a validar (`PUT /api/admin/certificates/:folio`). La verificación lo muestra como «anulado».
- **LinkedIn.** El campus abre `linkedin.com/profile/add` con:
  - el curso, «Solara Field School» como institución, el mes y el año de emisión;
  - el folio y el enlace de verificación.

  LinkedIn no admite una descripción por este medio. Para que salga el logo de Solara hace falta el número de su página de empresa en LinkedIn (`organizationId`), que todavía no está.
- **Demostración.** Folio de ejemplo `SFS-DEMO-…` sin validez, y «Agregar a LinkedIn» queda apagado.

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

### Créditos y referidos

Los créditos son descuentos en cursos de Solara. No se pueden pasar a otra persona ni cambiar por dinero. Cada movimiento queda en `credit_ledger` (migración 0008), y la misma tarea nunca se premia dos veces: la tabla no admite repetir el mismo motivo y la misma referencia.

| Se gana con | Cuándo lo revisa el servidor |
| --- | --- |
| Perfil completo, clases y cursos terminados, 7 días seguidos de estudio | Al guardar el estado del campus (`PUT /api/me/state/:key`). Solo cuentan clases que existen, de cursos con acceso. |
| Opinión de un curso terminado | `POST /api/me/reviews`. Llega a «Mensajes» del panel con el tema «opinion». |
| Compra pagada | Un porcentaje de lo pagado. |
| Invitación (`?ref=CÓDIGO`) | Quien invita y quien llegó invitado reciben su premio con la primera compra pagada del invitado. Una compra gratis no cuenta. |

Se usan al pagar marcando «Usar mis créditos». El servidor aplica los que alcancen, después del cupón y con el tope del panel. Mientras el pedido está pendiente, los créditos quedan apartados. Si el pedido se cancela, vuelven a estar disponibles. Si se reembolsa, se devuelven los créditos usados y se quitan los que se ganaron con ese pedido.

Las cantidades se cambian en el panel → Ajustes → Créditos y referidos (ajuste `rewards`). En la ficha de cada persona se ven su saldo, su código y sus movimientos, y el equipo puede sumar o restar créditos con un motivo. La regla está en `src/services/RewardService.js`. En el sitio se muestra con `site/js/rewards.js`; en la demostración se calcula en el navegador.

## En tu computadora

Necesitas Node.js 22 o superior y Wrangler (`npm.cmd install -g wrangler`).

```powershell
npm.cmd run server:migrate
npm.cmd run server:seed
```

`server:migrate` crea las tablas. `server:seed` carga los cursos, escuelas y rutas actuales de `site/js/data.js`.

Crea el archivo `server/.dev.vars` (no se sube a git) con lo siguiente:

```
APP_ENV=development
DEMO_PAYMENTS=true
SETUP_TOKEN=un-codigo-largo-de-al-menos-24-caracteres
MAIL_FROM=info@solarafieldschool.com
```

`APP_ENV=development` marca tu computadora como entorno local (ver «Entornos»). Sin esa línea, el servidor se comporta como producción.

`MAIL_FROM` es opcional. El enlace de «¿Olvidaste tu contraseña?» siempre aparece en la terminal; además:

- Con la clave de Google cargada (`npm.cmd run server:google-key -- archivo.json`, ver «Correo saliente»), el correo **sale de verdad** desde info@ con Gmail. Prueba solo con correos reales que controles.
- Con `MAIL_PROVIDER=cloudflare` en `.dev.vars`, `wrangler dev` solo simula el correo: no sale a internet y la terminal dice en qué archivo quedó (`server/.wrangler/tmp/email/…/email-html/…html`).

Luego crea tu cuenta de administrador e inicia el servidor:

```powershell
npm.cmd run server:admin -- --email tu@correo.com --name "Tu nombre"
npm.cmd run server:dev
```

`server:admin` te pide la contraseña en la terminal. Con el servidor iniciado, abre http://127.0.0.1:8787 para ver el sitio y http://127.0.0.1:8787/admin para el panel.

**Pedidos simulados (solo local).** Para probar Pedidos, Personas, el Resumen y el Excel de ingresos con datos:

```powershell
npm.cmd run server:simulate
```

Crea 25 personas (`…@simulacion.test`, sin contraseña: no pueden entrar) y 60 pedidos `SIM-0001`… de los últimos 6 meses, con pagos, reembolsos, cupones, pendientes, fallidos y cancelados, y el acceso a los cursos de los pagados. Volver a correrlo reemplaza la simulación anterior. Para borrarla: `npm.cmd run server:simulate -- --clean`. El script se niega a usar `--remote`: nunca toca Cloudflare.

`DEMO_PAYMENTS=true` muestra «Simular pago aprobado» en lugar de cobrar. Úsalo **solo** en tu computadora.

Para probar el servidor:

```powershell
npm.cmd run server:test
```

El comando corre dos tipos de prueba, y ninguno toca la base de `server:dev`:

- **Pruebas unitarias** (`tests/unit/`): validaciones, permisos y reglas del negocio sobre una base SQLite en memoria con las mismas migraciones.
- **Prueba de punta a punta** (`tests/run-e2e.mjs`):
  1. Crea una base nueva en `server/.wrangler/test-state`.
  2. Levanta `wrangler dev` en el puerto 8790.
  3. Recorre la API completa.
  4. Borra esa base al terminar.

Para correr cada tipo por separado, usa `server:test:unit` o `server:test:e2e`.

`npm.cmd run server:smoke` corre la misma prueba de punta a punta contra el servidor que ya está iniciado. Esa sí crea cuentas `@example.test` en tu base local.

## Publicar en producción

Todo se hace con tu cuenta de Cloudflare. Ejecuta los comandos desde la raíz del proyecto.

1. **Base de datos.** Crea la base:

   ```powershell
   wrangler d1 create solara
   ```

   Copia el `database_id` que muestra en `server/wrangler.jsonc`. Después crea las tablas y carga el catálogo:

   ```powershell
   wrangler d1 migrations apply solara --config server/wrangler.jsonc --remote
   node server/scripts/seed.mjs --remote
   ```

2. **Archivos.** Crea el bucket y copia los videos actuales:

   ```powershell
   wrangler r2 bucket create solara-files
   node server/scripts/upload-videos.mjs --remote
   ```

   Después de copiarlos, los videos se entregan desde R2. Los de `site/media/` quedan solo como respaldo y nunca se entregan sin revisar el acceso.

3. **Secretos.** Nunca van en archivos. Ejecuta cada comando y pega el valor cuando te lo pida:

   ```powershell
   wrangler secret put SETUP_TOKEN --config server/wrangler.jsonc
   wrangler secret put PAYPAL_CLIENT_ID --config server/wrangler.jsonc
   wrangler secret put PAYPAL_SECRET --config server/wrangler.jsonc
   wrangler secret put PAYPAL_WEBHOOK_ID --config server/wrangler.jsonc
   ```

   `SETUP_TOKEN` es opcional. Las tres claves de PayPal salen de tu cuenta de PayPal Business:

   - Entra en developer.paypal.com → *Apps & Credentials* y crea una app. De ahí salen el Client ID y el Secret.
   - Usa primero las de *Sandbox* y deja `PAYPAL_ENV` en `"sandbox"`.
   - Cuando todo funcione, cambia a las de *Live* y pon `PAYPAL_ENV` en `"live"` en `server/wrangler.jsonc`.

4. **Aviso de PayPal (webhook).** En la app de PayPal, agrega un webhook a `https://solarafieldschool.com/api/paypal/webhook` con los eventos `PAYMENT.CAPTURE.COMPLETED` y `PAYMENT.CAPTURE.REFUNDED`. Guarda su id como `PAYPAL_WEBHOOK_ID`. Sirve de respaldo si alguien cierra la ventana justo después de pagar.

5. **Publicar el Worker:**

   ```powershell
   wrangler deploy --config server/wrangler.jsonc
   ```

6. **Primer administrador.** Elige una de estas dos formas:

   - Desde la terminal:

     ```powershell
     node server/scripts/create-admin.mjs --email tu@correo.com --name "Tu nombre" --remote
     ```

   - Con el `SETUP_TOKEN`: una sola vez, envía `POST /api/setup` con `{token, email, name, password}`. Deja de funcionar en cuanto existe un administrador.

7. **Dominio.** Hoy solarafieldschool.com apunta al Worker de mantenimiento. Cuando quieras abrir el sitio:
   1. Quita la ruta `custom_domain` de `../wrangler.jsonc` (o borra ese Worker).
   2. Agrega `"routes": [{ "pattern": "solarafieldschool.com", "custom_domain": true }]` a `server/wrangler.jsonc`.
   3. Vuelve a publicar.

   El dominio está en la cuenta de Cloudflare de Jeancarlo: el despliegue debe hacerse con esa cuenta o con acceso a ella.

8. **Correo saliente.** Ver la sección «Correo saliente» más abajo. Después de cargar la clave de Google en tu computadora, cárgala también en Cloudflare:

   ```powershell
   npm.cmd run server:google-key -- C:\ruta\a\la-clave.json --remote
   ```

   Si el envío falla, la persona ve la respuesta de siempre y el motivo queda en los registros del Worker (`[correo] No se pudo enviar…`). Sin la clave, la opción no aparece y el administrador genera el enlace desde «Personas».

9. **Antes de abrir al público, revisa:**
   - `APP_ENV` está en `"production"` (lo está por defecto). Así los pagos simulados no existen aunque `DEMO_PAYMENTS` quede activo.
   - En el panel, Ajustes del sitio: el correo de contacto, las cifras de la portada (desmarca «son de ejemplo» solo si son reales), la garantía y el número de clases de vista previa. Por defecto es 0: sin pagar no se ve ninguna clase. Si quieres una clase gratis de muestra, márcala como «Vista previa gratis» en el curso.
   - Los videos de pago van solo en R2 (`scripts/upload-videos.mjs`), nunca en `site/media/`: lo que esté en `site/` es público en GitHub Pages.
   - Se publicaron las condiciones de compra y la política de privacidad que menciona la página de pago.

## Correo saliente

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
- **Sesiones.**
  - La sesión es una cookie `HttpOnly`, `Secure` y `SameSite=Lax` (`__Host-solara_session`). La base de datos guarda solo el hash del token. Vence a los 30 días.
  - Al cambiar la contraseña, el rol o el estado de una cuenta, se cierran sus sesiones.
- **Intentos fallidos.** Se permiten 8 cada 15 minutos por correo y por IP, tanto para el acceso como para cupones y mensajes.
- **Peticiones desde otros sitios.** Todo cambio exige el mismo origen y la cabecera `X-Solara`, que un formulario de otro sitio no puede enviar.
- **Política de contenido.** Solo se ejecutan scripts propios y de PayPal. No se permiten scripts en línea.
- **Precios.**
  - El navegador nunca envía el precio.
  - El servidor arma el pedido con los precios de la base de datos, valida el cupón y comprueba que PayPal cobró exactamente ese total antes de dar acceso.
  - No se puede comprar dos veces el mismo curso.
- **Videos.** Cada petición de video revisa la sesión y la matrícula. Las clases pagadas se entregan con `Cache-Control: private`.
- **Subidas.** Las imágenes se revisan por su contenido, no por la extensión. Los videos se suben por partes a R2 (hasta 5 GB) y solo los sube personal autorizado.
- **Protecciones del panel.** Ningún administrador puede quitarse su propio rol, y siempre queda al menos un administrador activo.
- **Datos que no se borran.**
  - Los cursos con ventas se archivan en lugar de borrarse.
  - Las cuentas con pedidos se desactivan en lugar de borrarse.
  - Los cupones ya usados se desactivan en lugar de borrarse.
- **Registro.** Cada cambio del panel queda en el registro de cambios (`audit_log`).
- **Limpieza.** Una tarea diaria borra las sesiones vencidas y los intentos viejos, y cancela los pedidos abandonados.

## Pendiente (fuera de este servidor)

- **Clave de Google para el correo**: el código ya envía el enlace de «¿Olvidaste tu contraseña?» desde info@ con Gmail. Faltan los pasos en Google y cargar la clave (sección «Correo saliente»).
- **Correo de confirmación de compra**: usar el mismo `sendMail` con una vista nueva en `src/views/mail/`.
- **Pagos con PayPal**: el código está listo, pero falta crear la cuenta de PayPal y cargar `PAYPAL_CLIENT_ID` y `PAYPAL_CLIENT_SECRET` con `wrangler secret put`.
- **Mensajes de error en inglés**: los de la API están en español.
- **Páginas estáticas de cursos nuevos**: los cursos creados desde el panel se ven en `curso.html?curso=<id>`. Para que tengan su propia página estática y entren en el sitemap, hay que correr `npm.cmd run seo:build` con los datos actualizados.
