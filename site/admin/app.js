// Panel de administración de Solara: arranque, acceso y rutas («#/sección/id?filtros»).
// Estructura MVC:
//   models/       llamadas a la API (los datos)
//   views/        funciones que arman el HTML a partir de los datos
//   controllers/  piden datos al modelo, muestran la vista y responden a los botones
//   core/         piezas compartidas (formato, campos, ventanas, estado de la sesión)
// El servidor revisa los permisos en cada petición: esta página no decide nada de seguridad.
import { setSession, can, session } from './core/state.js';
import { STATUS } from './core/format.js';
import { busy, formData, toast, trackForms, pageChanged, hasUnsaved, confirmLeave, forgetChanges, closeDialog, suspendDialog, resumeDialog } from './core/ui.js';
import { Auth } from './models/people.js';
import { Feedback } from './models/site.js';
import { navigation, loginForm, loading, loadError, environmentBanner, demoLogin } from './views/layout.js';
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
import * as blog from './controllers/blog.js';
import * as leads from './controllers/leads.js';
import * as texts from './controllers/texts.js';
import * as mails from './controllers/mails.js';
import * as agreements from './controllers/agreements.js';
import { openFinder } from './controllers/finder.js';

const $ = (id) => document.getElementById(id);

// Secciones del menú: grupo en que aparece, permiso que exige y controlador de la lista y de la ficha (#/sección/id).
const SECTIONS = [
    { id: 'panel', label: 'Resumen', permission: 'catalog', list: dashboard.show },
    { id: 'cursos', group: 'Contenido', label: 'Cursos y clases', permission: 'catalog', list: courses.index, detail: courses.show },
    { id: 'escuelas', group: 'Contenido', label: 'Escuelas y rutas', permission: 'catalog', list: schools.index },
    { id: 'archivos', group: 'Contenido', label: 'Imágenes, videos y logos', permission: 'catalog', list: media.index },
    { id: 'blog', group: 'Contenido', label: 'Blog', permission: 'blog', list: blog.index },
    { id: 'personas', group: 'Comunidad', label: 'Personas', permission: 'users', list: users.index, detail: users.show },
    { id: 'interesados', group: 'Comunidad', label: 'Interesados', permission: 'leads', list: leads.index },
    { id: 'mensajes', group: 'Comunidad', label: 'Mensajes', permission: 'feedback', list: site.feedback },
    { id: 'correos', group: 'Comunidad', label: 'Correos', permission: 'mail', list: mails.index },
    { id: 'pedidos', group: 'Ventas', label: 'Pedidos', permission: 'sales', list: sales.orders },
    { id: 'cupones', group: 'Ventas', label: 'Cupones', permission: 'sales', list: sales.coupons },
    { id: 'convenios', group: 'Ventas', label: 'Convenios y becas', permission: 'sales', list: agreements.index },
    { id: 'textos', group: 'Sitio', label: 'Textos del sitio', permission: 'settings', list: texts.index },
    { id: 'ajustes', group: 'Sitio', label: 'Ajustes del sitio', permission: 'settings', list: site.settings },
    { id: 'registro', group: 'Sitio', label: 'Registro de cambios', permission: 'audit', list: site.audit }
];

let counts = {};

const allowed = () => SECTIONS.filter((section) => can(section.permission));
const renderNav = (current) => { $('adm-nav').innerHTML = navigation(allowed(), current, counts); };

// En el celular el menú se abre con su botón y se cierra al elegir una sección.
function toggleMenu(open) {
    $('adm-menu').setAttribute('aria-expanded', String(open));
    $('adm-nav').classList.toggle('is-open', open);
}

async function updateBadge() {
    if (!can('feedback')) return;
    try { counts = { mensajes: await Feedback.countNew() }; } catch { /* no es grave */ }
    renderNav(currentSection());
}

const currentSection = () => location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[0] || 'panel';

// Dirección de la vista que está en pantalla.
let shown = null;

async function route() {
    const [name = 'panel', id] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/').map(decodeURIComponent);
    const query = new URLSearchParams(location.hash.split('?')[1] ?? '');
    if (name === 'logos') { location.hash = '#/archivos?tipo=logos'; return; }
    const section = SECTIONS.find((item) => item.id === (name || 'panel'));
    renderNav(section?.id);
    toggleMenu(false);
    if (!section || !can(section.permission)) { location.hash = '#/panel'; return; }
    shown = location.hash;

    // Contenedor nuevo en cada vista: así no se acumulan los eventos de vistas anteriores.
    const el = $('adm-main').cloneNode(false);
    el.innerHTML = loading();
    $('adm-main').replaceWith(el);
    try {
        const controller = id && section.detail ? section.detail : section.list;
        await controller({ el, id, query, updateBadge });
        // Con una conexión lenta, la persona ya pudo abrir otra sección: esta vista no cambia nada.
        if (!el.isConnected) return;
        trackForms(el);
        document.title = `${section.label} | Administración Solara`;
        el.querySelector('h1')?.focus({ preventScroll: true });
        // «?nuevo=1» abre el formulario de crear. Se quita de la dirección para que no se abra otra vez al recargar.
        if (query.has('nuevo')) {
            history.replaceState(null, '', `#/${section.id}`);
            shown = location.hash;
            el.querySelector('[id^="new-"]')?.click();
        }
    } catch (error) {
        if (error?.status === 401) return showLogin('Tu sesión terminó. Vuelve a entrar.');
        if (!el.isConnected) return;
        el.innerHTML = loadError(error?.message);
        el.querySelector('#adm-retry').addEventListener('click', route);
    }
}

// Cambió la dirección. Si hay algo escrito sin guardar, pregunta antes de dibujar la otra sección; si la
// persona se queda, vuelve la dirección de lo que tiene en pantalla (replaceState no avisa otra vez).
function onHashChange() {
    if (location.hash === shown || $('adm-shell').hidden) return;
    if (!confirmLeave()) return history.replaceState(null, '', shown || '#/panel');
    forgetChanges();
    closeDialog();
    route();
}

function showLogin(message = '') {
    suspendDialog();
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
        gate.querySelector('.adm-error').textContent = 'Listo: los datos de ejemplo volvieron a como estaban al principio.';
    });
    gate.querySelector('[data-demo-role]')?.focus();
}

async function start() {
    const before = session.me?.id;
    try {
        setSession(await Auth.me());
    } catch (error) {
        if (error.status === 401) return showLogin();
        if (error.status === 403) return showLogin('Tu cuenta no tiene permiso para el panel. Entra con una cuenta de administrador.');
        return showLogin(error.message);
    }
    $('adm-gate').hidden = true;
    $('adm-shell').hidden = false;
    $('adm-who').textContent = `${session.me.name} · ${STATUS[session.me.role][0]}`;
    await updateBadge();
    // La sesión venció y volvió a entrar la misma persona: sigue donde estaba, con lo que escribió.
    const same = before === session.me.id && location.hash === shown;
    if ((resumeDialog() || pageChanged()) && same) return toast('Volviste a entrar. Lo que escribiste sigue aquí: guárdalo de nuevo.');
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
const drawThemeToggle = () => renderA11yButton(renderThemeToggle($('adm-who')));
drawThemeToggle();
document.addEventListener('solara:theme', drawThemeToggle);

$('adm-menu').addEventListener('click', () => toggleMenu($('adm-menu').getAttribute('aria-expanded') !== 'true'));
$('adm-find').addEventListener('click', () => openFinder(allowed()));
document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k' || $('adm-shell').hidden) return;
    event.preventDefault();
    openFinder(allowed());
});

$('adm-logout').addEventListener('click', (event) => {
    const videos = courses.uploading().map((upload) => `«${upload.title}»`).join(', ');
    if (videos && !confirm(`Todavía se está subiendo el video de ${videos}. Si cierras la sesión, la subida se cancela. ¿Quieres cerrarla?`)) return;
    if (!confirmLeave()) return;
    busy(event.currentTarget, async () => {
        // Con 401 la sesión ya no existe. Con cualquier otra falla sigue abierta: no se dice lo contrario.
        await Auth.logout().catch((error) => { if (error.status !== 401) throw new Error('No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo.'); });
        forgetChanges();
        setSession({ user: null, permissions: {} });
        showLogin('Cerraste sesión.');
    });
});
// «Ir al contenido» mueve el cursor sin cambiar la dirección: aquí el # dice qué sección se ve.
document.querySelector('.adm-skip').addEventListener('click', (event) => {
    event.preventDefault();
    ($('adm-shell').hidden ? $('adm-gate').querySelector('input, button') : $('adm-main'))?.focus();
});
window.addEventListener('hashchange', onHashChange);
// «Volver a cargar» después de guardar. Si en la página quedó algo escrito, no se redibuja: se perdería.
window.addEventListener('adm:refresh', () => { if (!pageChanged()) route(); });
// Si el acceso ya está en pantalla no se vuelve a dibujar: borraría lo que la persona escribe ahí.
window.addEventListener('adm:unauthorized', (event) => { if ($('adm-gate').hidden) showLogin(event.detail); });
// Cerrar o recargar la pestaña con algo sin guardar o con un video subiendo: el navegador pregunta antes.
window.addEventListener('beforeunload', (event) => { if (hasUnsaved() || courses.uploading().length) event.preventDefault(); });

// Demostración: «admin.html?demo=admin» o «?demo=editor» (enlaces de la página de acceso) entra directo.
const demoRole = new URLSearchParams(location.search).get('demo');
if (!environment.backend && ['admin', 'editor'].includes(demoRole)) {
    await Auth.demo(demoRole);
    history.replaceState(null, '', location.pathname + '#/panel');
}
start();
