# Solara Field School

- `site/`: sitio estático (HTML/CSS/JS), publicado también en GitHub Pages en modo demostración.
- `server/`: Worker de Cloudflare con API, D1 y R2, que entrega `site/` con cuentas, pagos y panel `/admin`. Ver `server/README.md`.
- El Laravel de la raíz (`app/`, `routes/web.php`, `resources/`) es solo un esqueleto sin uso: el producto no corre en Laravel.

## Entornos (una sola base de código)

- **`demo`:** GitHub Pages, sin servidor. Aviso «Versión de demostración».
  - Cuenta de estudiante de demostración.
  - Panel con «Administrador» y «Colaborador» de demostración, que usa `site/admin/models/demo/` con datos de ejemplo guardados en el navegador.
  - Nunca se conecta a datos reales. Si agregas una ruta a la API del panel, agrégala también en `models/demo/server.js`.
- **`development`:** tu computadora, con `APP_ENV=development` en `server/.dev.vars`. Cuentas reales y base de datos local, sin cuenta de demostración.
- **`production`:** Cloudflare, con `APP_ENV: "production"`, que es el valor por defecto. Sin demostración ni pagos simulados.

El comportamiento por entorno se decide solo en `server/src/config/environment.js` (servidor) y `site/environment.js` (sitio). No dupliques código por entorno: agrega una opción a esos archivos. Detalle en `server/README.md` → «Entornos».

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
- **Arranque.** `app.js` hace las rutas y el acceso.
- **Pruebas.** Cada vista nueva lleva su prueba en `tests/admin/` (`npm.cmd run test:admin`).

## Reglas de trabajo

- **Pruebas.** Cada cambio del servidor lleva su prueba en `server/tests/unit/`. Antes de dar algo por terminado, corre `npm.cmd run server:test` (entorno aislado), `npm.cmd run test:admin` y `npm.cmd run test:site`.
- **Nada externo sin pedirlo.** No hagas commit, push ni deploy a Cloudflare sin que se pida.
- **Sin secretos en `site/`.** Nunca van contraseñas ni claves de PayPal; los secretos van con `wrangler secret put`.
- **Dominio.** solarafieldschool.com está en la cuenta de Cloudflare de Jeancarlo.
- **Idioma.** Textos para personas en español, claros y sin jerga.
