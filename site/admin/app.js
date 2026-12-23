// Panel de administración de Solara: arranque, acceso y rutas («#/sección/id?filtros»).
// Estructura MVC:
//   models/       llamadas a la API (los datos)
//   views/        funciones que arman el HTML a partir de los datos
//   controllers/  piden datos al modelo, muestran la vista y responden a los botones
//   core/         piezas compartidas (formato, campos, ventanas, estado de la sesión)
// El servidor revisa los permisos en cada petición: esta página no decide nada de seguridad.
import { setSession, can, session } from './core/state.js';
import { busy, formData, toast, trackForms, pageChanged, hasUnsaved, confirmLeave, confirmAction, forgetChanges, closeDialog, suspendDialog, resumeDialog } from './core/ui.js';
import { confirmWith, onOtherAccount } from './models/api.js';
import { guardLinks } from '../js/ask.js';
import { Auth } from './models/people.js';
import { Feedback } from './models/site.js';
import { navigation, loginForm, loading, loadError, noAccess, accountBadge, environmentBanner, demoLogin, languageSwitch } from './views/layout.js';
import { tr, lang, pick, saveLanguage } from './core/language.js';
import { environment } from '../js/environment.js';
import { renderThemeToggle } from '../js/theme.js';
import { renderA11yButton } from '../js/a11y.js';
import * as dashboard from './controllers/dashboard.js';
import * as courses from './controllers/courses.js';
import * as schools from './controllers/schools.js';
import * as media from './controllers/media.js';
import * as users from './controllers/users.js';
import * as sales from './controllers/sales.js';
import * as site from './controllers/site.js';
import * as messages from './controllers/messages.js';
import * as blog from './controllers/blog.js';
import * as leads from './controllers/leads.js';
import * as texts from './controllers/texts.js';
import * as mails from './controllers/mails.js';
import * as agreements from './controllers/agreements.js';
import * as notifications from './controllers/notifications.js';
import * as chat from './controllers/chat.js';
import { startPresence, stopPresence, withCount } from './controllers/chat-presence.js';
import { openFinder } from './controllers/finder.js';

const $ = (id) => document.getElementById(id);

// Secciones del menú: grupo en que aparece, permiso que exige y controlador de la lista y de la ficha (#/sección/id).
const SECTIONS = [
    { id: 'panel', label: tr('Resumen', 'Overview'), permission: 'catalog', list: dashboard.show },
    { id: 'cursos', group: tr('Contenido', 'Content'), label: tr('Cursos y clases', 'Courses and lessons'), permission: 'catalog', list: courses.index, detail: courses.show },
    { id: 'escuelas', group: tr('Contenido', 'Content'), label: tr('Escuelas y rutas', 'Schools and paths'), permission: 'catalog', list: schools.index },
    { id: 'archivos', group: tr('Contenido', 'Content'), label: tr('Imágenes, videos y logos', 'Images, videos and logos'), permission: 'catalog', list: media.index },
    { id: 'blog', group: tr('Contenido', 'Content'), label: 'Blog', permission: 'blog', list: blog.index },
    { id: 'personas', group: tr('Comunidad', 'Community'), label: tr('Personas', 'People'), permission: 'users', list: users.index, detail: users.show },
    { id: 'interesados', group: tr('Comunidad', 'Community'), label: tr('Interesados', 'Waitlist'), permission: 'leads', list: leads.index },
    { id: 'chat', group: tr('Comunidad', 'Community'), label: 'Chat', permission: 'chat', list: chat.index, detail: chat.show },
    { id: 'notificaciones', group: tr('Comunidad', 'Community'), label: tr('Notificaciones', 'Notifications'), permission: 'notify', list: notifications.index, detail: notifications.show },
    { id: 'mensajes', group: tr('Comunidad', 'Community'), label: tr('Mensajes', 'Messages'), permission: 'feedback', list: messages.index },
    { id: 'correos', group: tr('Comunidad', 'Community'), label: tr('Correos', 'Emails'), permission: 'mail', list: mails.index },
    { id: 'pedidos', group: tr('Ventas', 'Sales'), label: tr('Pedidos', 'Orders'), permission: 'sales', list: sales.orders },
    { id: 'cupones', group: tr('Ventas', 'Sales'), label: tr('Cupones', 'Coupons'), permission: 'sales', list: sales.coupons },
    { id: 'convenios', group: tr('Ventas', 'Sales'), label: tr('Convenios y becas', 'Agreements and scholarships'), permission: 'sales', list: agreements.index },
    { id: 'textos', group: tr('Sitio', 'Site'), label: tr('Textos del sitio', 'Site texts'), permission: 'settings', list: texts.index },
    { id: 'ajustes', group: tr('Sitio', 'Site'), label: tr('Ajustes del sitio', 'Site settings'), permission: 'settings', list: site.settings },
    { id: 'registro', group: tr('Sitio', 'Site'), label: tr('Registro de cambios', 'Activity log'), permission: 'audit', list: site.audit }
];

let counts = {};

const allowed = () => SECTIONS.filter((section) => can(section.permission));
// Vuelve a escribir el menú solo si algo cambió, y sin perder el lugar: ni lo desplazado ni la opción donde está el teclado.
let drawnNav = '';
function renderNav(current) {
    const html = navigation(allowed(), current, counts);
    if (html === drawnNav) return;
    drawnNav = html;
    const nav = $('adm-nav');
    const top = nav.scrollTop;
    const at = nav.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
    nav.innerHTML = html;
    nav.scrollTop = top;
    if (at) nav.querySelector(`a[href="${at}"]`)?.focus({ preventScroll: true });
}

// En el celular el menú se abre con su botón y se cierra al elegir una sección.
function toggleMenu(open) {
    $('adm-menu').setAttribute('aria-expanded', String(open));
    $('adm-nav').classList.toggle('is-open', open);
}

function setCount(section, total) {
    counts = { ...counts, [section]: total };
    renderNav(currentSection());
}
// `known`: los números de mensajes, si ya se pidieron. Los devuelve para quien también los muestra.
async function updateBadge(known = null) {
    if (!can('feedback')) return null;
    try {
        const found = known ?? await Feedback.counts();
        setCount('mensajes', found.new);
        return found;
    } catch { return null; /* no es grave */ }
}

const currentSection = () => location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[0] || 'panel';

// Dirección de la vista que está en pantalla.
let shown = null;

// Cada página empieza desde arriba. Con «Atrás», o al volver de una ficha a su lista, se sigue donde se estaba. Al filtrar no
// se mueve (null). De eso se encarga solo el panel: el navegador movería la página antes de que se anote su lugar.
history.scrollRestoration = 'manual';
const left = new Map(); // dirección → cuánto se había bajado
let landing = null; // hasta dónde bajará la vista que todavía carga (null: ya cargó y vale lo que la persona se movió)
let place = 0; // qué entrada del historial está en pantalla: así se sabe si se tocó «Atrás» o «Adelante», y cuánto
const pathOf = (hash) => (hash ?? '').split('?')[0];
const pageOf = (hash) => new URLSearchParams((hash ?? '').split('?')[1] ?? '').get('page') ?? '1';
function startingPoint(from, to) {
    if (history.state?.seen) return left.get(to) ?? 0;
    if (pathOf(from).startsWith(`${pathOf(to)}/`)) return left.get(to) ?? 0;
    return pathOf(from) === pathOf(to) && pageOf(from) === pageOf(to) ? null : 0;
}

const titleOf = (section) => `${section.label} | ${tr('Administración Solara', 'Solara Admin')}`;

async function route(start = null) {
    landing = start;
    const [name = 'panel', id] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/').map(decodeURIComponent);
    const query = new URLSearchParams(location.hash.split('?')[1] ?? '');
    if (name === 'logos') { location.replace('#/archivos?tipo=logos'); return; }
    const section = SECTIONS.find((item) => item.id === (name || 'panel'));
    renderNav(section?.id);
    toggleMenu(false);
    // En una pantalla baja el menú se desplaza: la sección abierta queda a la vista.
    $('adm-nav').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    if (!section) { location.replace('#/panel'); return; }
    shown = location.hash;
    // Al volver a donde se estaba, el índice de la página no baja a la parte que dice la dirección.
    if (history.state?.seen && left.has(shown)) query.delete('seccion');
    place = history.state?.place ?? place + 1;
    history.replaceState({ ...history.state, seen: true, place }, '');

    // Contenedor nuevo en cada vista: así no se acumulan los eventos de vistas anteriores.
    const el = $('adm-main').cloneNode(false);
    el.innerHTML = loading(section.label);
    $('adm-main').replaceWith(el);
    if (start !== null) scrollTo(0, 0);
    if (!can(section.permission)) {
        el.innerHTML = noAccess(section.label);
        document.title = withCount(titleOf(section));
        return el.querySelector('h1').focus({ preventScroll: true });
    }
    try {
        const controller = id && section.detail ? section.detail : section.list;
        await controller({ el, id, query, updateBadge });
        // Con una conexión lenta, la persona ya pudo abrir otra sección: esta vista no cambia nada.
        if (!el.isConnected) return;
        trackForms(el);
        document.title = withCount(titleOf(section));
        el.querySelector('h1')?.focus({ preventScroll: true });
        if (start) scrollTo(0, start);
        landing = null;
        // «?nuevo=1» abre el formulario de crear. Se quita de la dirección para que no se abra otra vez al recargar.
        if (query.has('nuevo')) {
            history.replaceState(history.state, '', `#/${section.id}`);
            shown = location.hash;
            el.querySelector('[id^="new-"]')?.click();
        }
    } catch (error) {
        if (error?.status === 401) return showLogin(tr('Tu sesión terminó. Vuelve a entrar.', 'Your session ended. Sign in again.'));
        if (!el.isConnected) return;
        el.innerHTML = loadError(error?.message);
        el.querySelector('#adm-retry').addEventListener('click', () => route());
    }
}

// Cambió la dirección. Si hay algo escrito sin guardar, pregunta antes de dibujar la otra sección. Mientras tanto
// la dirección sigue siendo la de lo que está en pantalla (replaceState no avisa otra vez).
async function onHashChange({ oldURL }) {
    if (location.hash === shown || $('adm-shell').hidden) return;
    if (hasUnsaved()) {
        const target = location.hash;
        // Se regresa a la entrada de este formulario en el historial, sin borrar las demás: con un enlace es una atrás; con «Atrás»
        // o «Adelante», las que se movió.
        const steps = history.state ? place - history.state.place : -1;
        if (steps) history.go(steps); else history.replaceState(history.state, '', shown);
        // Otra vez «Atrás» con la pregunta ya abierta: se contesta esa, para no retroceder dos secciones.
        if (document.querySelector('dialog.ask[open]')) return;
        if (!(await confirmLeave())) return;
        forgetChanges();
        if (steps) history.go(-steps); else location.hash = target;
        return;
    }
    forgetChanges();
    closeDialog();
    // El buscador de una lista cambia la dirección sin volver a dibujarla: el lugar se anota con las dos.
    const y = landing ?? scrollY;
    left.set(shown, y);
    left.set(new URL(oldURL).hash, y);
    route(startingPoint(shown, location.hash));
}

function showLogin(message = '') {
    suspendDialog();
    stopPresence();
    $('adm-shell').hidden = true;
    const gate = $('adm-gate');
    gate.hidden = false;
    if (!environment.backend) return showDemoLogin(gate, message);
    gate.innerHTML = loginForm(message);
    const form = $('adm-login');
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const error = form.querySelector('.adm-error');
        error.textContent = '';
        await busy(form.querySelector('[type="submit"]'), async () => {
            try {
                await Auth.login(formData(form));
                form.elements.password.value = '';
                await start();
            } catch (problem) {
                error.textContent = problem.message;
            }
        });
    });
    gate.querySelector('[autofocus]')?.focus();
}

// Demostración: botones para entrar como administrador o colaborador de ejemplo.
function showDemoLogin(gate, message) {
    gate.innerHTML = demoLogin(message);
    gate.querySelectorAll('[data-demo-role]').forEach((button) => button.addEventListener('click', async () => {
        await Auth.demo(button.dataset.demoRole);
        location.hash = '#/panel';
        await start();
    }));
    gate.querySelector('#adm-demo-reset').addEventListener('click', async () => {
        const { reset } = await import('./models/demo/store.js');
        reset();
        gate.querySelector('.adm-error').textContent = tr('Listo: los datos de ejemplo volvieron a como estaban al principio.', 'Done: the sample data is back to how it was at the start.');
    });
    gate.querySelector('[data-demo-role]')?.focus();
}

// De quién es la sesión del panel en este navegador: así se enteran las demás pestañas. La del campus es la de site/js/backend.js.
const ACCOUNT = 'solara-panel-account';
const CAMPUS_ACCOUNT = 'solara-account';
const tellTabs = (id) => { try { if (id) localStorage.setItem(ACCOUNT, id); else localStorage.removeItem(ACCOUNT); } catch { /* sin almacenamiento, lo dice el servidor en la próxima consulta */ } };

// En otra pestaña se cerró la sesión o entró otra persona: aquí no quedan a la vista los datos de antes.
let checking = false;
async function checkAccount() {
    if (checking || $('adm-shell').hidden) return;
    checking = true;
    try {
        const { user } = await Auth.me().catch((error) => { if ([401, 403].includes(error.status)) return { user: null }; throw error; });
        if (user?.id === session.me?.id) return;
        await start(tr('La sesión se cerró en otra pestaña.', 'The session was closed in another tab.'), tr('En otra pestaña entró una cuenta de estudiante, y el navegador mantiene una sola a la vez. Entra de nuevo con la tuya. Para tener las dos abiertas, usa una ventana de incógnito para una de ellas.', 'A student account signed in on another tab, and the browser keeps only one at a time. Sign in again with yours. To keep both open, use a private window for one of them.'));
        if (!$('adm-shell').hidden) toast(tr(`En otra pestaña entró ${session.me.name}: el panel ya muestra esa cuenta.`, `${session.me.name} signed in on another tab: the panel now shows that account.`), false, 'info');
    } catch { /* sin conexión: se sabrá en la próxima consulta */ } finally { checking = false; }
}

// `ended` y `student`: qué decir si ya no hay sesión, o si la que hay es de una cuenta de estudiante.
async function start(ended = '', student = tr('Tu cuenta no tiene permiso para el panel. Entra con una cuenta de administrador o colaborador.', 'Your account can’t use the panel. Sign in with an administrator or collaborator account.')) {
    const before = session.me?.id;
    try {
        setSession(await Auth.me());
    } catch (error) {
        if (error.status === 401) return showLogin(ended);
        if (error.status === 403) return showLogin(student);
        return showLogin(error.message);
    }
    tellTabs(session.me.id);
    if (before && before !== session.me.id) chat.forgetDrafts();
    $('adm-gate').hidden = true;
    $('adm-shell').hidden = false;
    $('adm-who').innerHTML = accountBadge(session.me);
    await updateBadge();
    if (can('chat')) startPresence((total) => setCount('chat', total));
    // La sesión venció y volvió a entrar la misma persona: sigue donde estaba, con lo que escribió.
    const same = before === session.me.id && location.hash === shown;
    if ((resumeDialog() || pageChanged()) && same) return toast(tr('Volviste a entrar. Lo que escribiste sigue aquí: guárdalo de nuevo.', 'You’re signed in again. What you wrote is still here: save it again.'));
    forgetChanges();
    closeDialog();
    route();
}

// La copia de GitHub Pages ya trae un aviso escrito (scripts/version-assets.mjs): queda solo el del entorno en que se abre.
document.querySelector('body > .env-banner')?.remove();
document.body.insertAdjacentHTML('afterbegin', environmentBanner(environment.banner));
// Alto del aviso en --env-banner-h, para que la barra lateral fija no se corte abajo.
const banner = document.querySelector('body > .env-banner');
if (banner) {
    const update = () => document.documentElement.style.setProperty('--env-banner-h', `${banner.offsetHeight}px`);
    update();
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(banner);
}

// Botones de modo claro / oscuro y de accesibilidad en la barra lateral, junto a quién está conectado.
const drawThemeToggle = () => renderA11yButton(renderThemeToggle($('adm-who'), pick), pick);
drawThemeToggle();
document.addEventListener('solara:theme', drawThemeToggle);

// Los textos fijos de admin.html están en inglés; en español se cambian por los de data-es*.
if (lang() === 'es') {
    for (const element of document.querySelectorAll('[data-es]')) element.textContent = element.dataset.es;
    for (const element of document.querySelectorAll('[data-es-label]')) element.setAttribute('aria-label', element.dataset.esLabel);
    document.title = document.body.dataset.titleEs;
}

// Botones «English | Español» del menú y de la página de acceso. La página se vuelve a cargar en la misma sección (el # sigue en la
// dirección), así que antes se pregunta por lo que no se ha guardado, igual que al salir.
let reloading = false;
async function changeLanguage(value) {
    if (value === lang() || !(await finishUploads(tr('Si cambias el idioma, la subida se cancela.', 'If you change the language, the upload is canceled.'), tr('Cambiar idioma', 'Change language'))) || !(await confirmLeave())) return;
    try { saveLanguage(value); } catch { toast(tr('Este navegador no deja guardar el idioma. Revisa si bloquea los datos del sitio.', 'This browser won’t save the language. Check whether it blocks site data.'), true); return; }
    forgetChanges();
    reloading = true;
    location.reload();
}
$('adm-lang').outerHTML = languageSwitch();
document.addEventListener('click', (event) => { const button = event.target.closest('[data-language]'); if (button?.closest('.adm-lang')) changeLanguage(button.dataset.language); });

$('adm-menu').addEventListener('click', () => toggleMenu($('adm-menu').getAttribute('aria-expanded') !== 'true'));
$('adm-find').addEventListener('click', () => openFinder(allowed()));
document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k' || $('adm-shell').hidden) return;
    event.preventDefault();
    openFinder(allowed());
});

// Con un video subiendo, pregunta antes de algo que lo cancela. `label` es la acción («Cerrar sesión»).
async function finishUploads(effect, label, title = tr(`¿${label}?`, `${label}?`)) {
    const videos = courses.uploading().map((upload) => tr(`«${upload.title}»`, `“${upload.title}”`)).join(', ');
    return !videos || confirmAction(`${tr(`Todavía se está subiendo el video de ${videos}.`, `The video for ${videos} is still uploading.`)} ${effect}`, { label, title });
}

$('adm-logout').addEventListener('click', async ({ currentTarget: button }) => {
    if (!(await finishUploads(tr('Si cierras la sesión, la subida se cancela.', 'If you sign out, the upload is canceled.'), tr('Cerrar sesión', 'Sign out'), tr('¿Cerrar la sesión?', 'Sign out?')))) return;
    if (!(await confirmLeave())) return;
    busy(button, async () => {
        // Con 401 la sesión ya no existe. Con cualquier otra falla sigue abierta: no se dice lo contrario.
        await Auth.logout().catch((error) => { if (error.status !== 401) throw new Error(tr('No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo.', 'We couldn’t sign you out. Check your connection and try again.')); });
        forgetChanges();
        chat.forgetDrafts();
        tellTabs(null);
        setSession({ user: null, permissions: {} });
        showLogin(tr('Cerraste sesión.', 'You signed out.'));
    });
});
// «Ir al contenido» mueve el cursor sin cambiar la dirección: aquí el # dice qué sección se ve.
document.querySelector('.adm-skip').addEventListener('click', (event) => {
    event.preventDefault();
    ($('adm-shell').hidden ? $('adm-gate').querySelector('input, button') : $('adm-main'))?.focus();
});
window.addEventListener('hashchange', onHashChange);
// Una vista cambió su propia dirección sin volver a dibujarse (keepAddress en core/ui.js).
window.addEventListener('adm:address', () => { shown = location.hash; });
// «Volver a cargar» después de guardar. Si en la página quedó algo escrito, no se redibuja: se perdería.
window.addEventListener('adm:refresh', () => { if (!pageChanged()) route(); });
// Si el acceso ya está en pantalla no se vuelve a dibujar: borraría lo que la persona escribe ahí.
window.addEventListener('adm:unauthorized', (event) => { if ($('adm-gate').hidden) showLogin(event.detail); });
window.addEventListener('storage', ({ key }) => { if (key === null || key === ACCOUNT || key === CAMPUS_ACCOUNT) checkAccount(); });
window.addEventListener('pageshow', (event) => { if (event.persisted) checkAccount(); }); // «Atrás» a una copia guardada del panel
onOtherAccount(checkAccount);
// Un enlace que sale del panel con algo sin guardar: pregunta la ventana propia.
guardLinks(hasUnsaved, async () => { const free = await confirmLeave(); if (free) forgetChanges(); return free; });
// Lo que el servidor pide confirmar antes de guardar («3 personas tienen este curso. ¿Cambiarlo?»).
confirmWith((message) => confirmAction(message, { label: tr('Sí, continuar', 'Yes, continue'), danger: false, title: tr('Confirma este cambio', 'Confirm this change') }));
// Cerrar o recargar la pestaña con algo sin guardar o con un video subiendo: solo puede preguntar el navegador.
window.addEventListener('beforeunload', (event) => { if (!reloading && (hasUnsaved() || courses.uploading().length)) event.preventDefault(); });

// Demostración: «admin.html?demo=admin» o «?demo=editor» (enlaces de la página de acceso) entra directo.
const demoRole = new URLSearchParams(location.search).get('demo');
if (!environment.backend && ['admin', 'editor'].includes(demoRole)) {
    await Auth.demo(demoRole);
    history.replaceState(null, '', location.pathname + '#/panel');
}
start();
