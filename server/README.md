# Servidor de Solara (sitio + base de datos + panel de administración)

Un Worker de Cloudflare que entrega el sitio de `site/` y agrega lo que un sitio estático no puede hacer:

- **Cuentas reales**: registro, acceso, sesiones y cambio de contraseña.
- **Pagos con PayPal**: el servidor calcula el total y valida el cupón. Solo da acceso cuando PayPal confirma el cobro.
- **Videos protegidos**: `/media/<curso>-<n>.mp4` se entrega solo a quien tiene acceso a esa clase.
- **Progreso del campus**: queda guardado en la cuenta y se ve en cualquier dispositivo.
- **Mensajes de «Escríbenos»**: llegan al panel.
- **Panel de administración en `/admin`**: cursos, clases, videos, imágenes, escuelas, rutas, personas, pedidos, reembolsos, cupones, mensajes, ajustes del sitio, registro de cambios y exportación a CSV.

Es un Worker **distinto** del de mantenimiento (`../wrangler.jsonc`, que hoy responde en solarafieldschool.com), así que trabajar aquí no cambia el sitio publicado.

Sin el servidor, por ejemplo en GitHub Pages, `site/` sigue funcionando igual que antes, en modo demostración.

## Piezas

| Pieza | Dónde |
| --- | --- |
| Base de datos (Cloudflare D1, SQLite) | `migrations/0001_init.sql` |
| Archivos subidos: videos e imágenes (Cloudflare R2) | bucket `solara-files` |
| API | `src/` (ver «Arquitectura») |
| Panel | `site/admin.html`, `site/admin.css` y `site/admin/` (ver «Panel en MVC») |
| Conexión del sitio con la API | `site/backend.js`, llamado desde `site/data.js` |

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
| «¿Olvidaste tu contraseña?» | Aviso (no hay cuentas) | El enlace aparece en la terminal de `server:dev`. Con `MAIL_FROM` en `.dev.vars`, también se genera el correo simulado (no sale a internet; la terminal dice en qué archivo quedó) | Llega por correo (Cloudflare Email Service). Sin `MAIL_FROM`, pide escribir a la escuela |

Dónde se decide cada cosa:

- **Servidor:** `src/config/environment.js`. Ante cualquier duda usa producción, que es lo más restrictivo.
- **Sitio:** `site/environment.js`. Lee la marca `<meta name="solara-env">` que agrega el servidor y, si no la encuentra, se comporta como demostración.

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

- `store.js` tiene los datos de ejemplo, armados a partir de `site/data.js` y guardados solo en el navegador.
- `server.js` atiende las mismas rutas con los mismos permisos por rol.
- Los controladores y las vistas no cambian.
- En desarrollo y producción esa carpeta nunca se carga.

### Roles

| Rol | Qué puede hacer |
| --- | --- |
| **admin** | Todo. |
| **editor** | Catálogo (cursos, clases, videos, imágenes, escuelas y rutas) y mensajes. No ve ventas, personas ni ajustes. |
| **student** | Su propio campus. |

## En tu computadora

Necesitas Node.js 22 o superior y Wrangler (`npm.cmd install -g wrangler`).

```powershell
npm.cmd run server:migrate
npm.cmd run server:seed
```

`server:migrate` crea las tablas. `server:seed` carga los cursos, escuelas y rutas actuales de `site/data.js`.

Crea el archivo `server/.dev.vars` (no se sube a git) con lo siguiente:

```
APP_ENV=development
DEMO_PAYMENTS=true
SETUP_TOKEN=un-codigo-largo-de-al-menos-24-caracteres
MAIL_FROM=no-responder@solarafieldschool.com
```

`APP_ENV=development` marca tu computadora como entorno local (ver «Entornos»). Sin esa línea, el servidor se comporta como producción.

`MAIL_FROM` es opcional. Con esa línea, «¿Olvidaste tu contraseña?» también arma el correo, pero `wrangler dev` solo lo simula: no sale a internet. La terminal muestra el remitente, el destinatario y el asunto, y en qué archivo quedó el correo (`server/.wrangler/tmp/email/…/email-html/…html`, que se abre en el navegador). El enlace también aparece en la terminal.

Luego crea tu cuenta de administrador e inicia el servidor:

```powershell
npm.cmd run server:admin -- --email tu@correo.com --name "Tu nombre"
npm.cmd run server:dev
```

`server:admin` te pide la contraseña en la terminal. Con el servidor iniciado, abre http://127.0.0.1:8787 para ver el sitio y http://127.0.0.1:8787/admin para el panel.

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

8. **Correo saliente** (para «¿Olvidaste tu contraseña?»). Usa Cloudflare Email Service, sin claves. Este paso también se hace en la cuenta de Jeancarlo:
   1. Activa el envío para el dominio. Cloudflare agrega solo los registros DNS (SPF y DKIM):

      ```powershell
      npx wrangler email sending enable solarafieldschool.com
      ```

   2. En `server/wrangler.jsonc`, pon `"MAIL_FROM": "no-responder@solarafieldschool.com"`. Debe ser la misma dirección de `allowed_sender_addresses` en `send_email`.
   3. Vuelve a publicar.
   4. Prueba «¿Olvidaste tu contraseña?» con un correo tuyo real (no inventado: los rebotes dañan la reputación del dominio).

   Si el envío falla, la persona ve la respuesta de siempre y el motivo queda en los registros del Worker (`[correo] No se pudo enviar…`). Mientras `MAIL_FROM` esté vacío, la opción no aparece y el administrador genera el enlace desde «Personas».

9. **Antes de abrir al público, revisa:**
   - `APP_ENV` está en `"production"` (lo está por defecto). Así los pagos simulados no existen aunque `DEMO_PAYMENTS` quede activo.
   - En el panel, Ajustes del sitio: el correo de contacto, las cifras de la portada (desmarca «son de ejemplo» solo si son reales) y el número de clases de vista previa.
   - Se publicaron las condiciones de compra y la política de privacidad que menciona la página de pago.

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

- **Activar el correo en Cloudflare**: el código ya envía el enlace de «¿Olvidaste tu contraseña?» por correo (`src/lib/mail.js` y la vista `src/views/mail/passwordReset.js`). Falta activar el dominio y poner `MAIL_FROM` (paso 8 de «Publicar en producción»).
- **Correo de confirmación de compra**: usar el mismo `sendMail` con una vista nueva en `src/views/mail/`.
- **Mensajes de error en inglés**: los de la API están en español.
- **Páginas estáticas de cursos nuevos**: los cursos creados desde el panel se ven en `curso.html?curso=<id>`. Para que tengan su propia página estática y entren en el sitemap, hay que correr `npm.cmd run seo:build` con los datos actualizados.
