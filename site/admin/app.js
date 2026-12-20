// Panel de administración de Solara: arranque, acceso y rutas («#/sección/id?filtros»).
// Estructura MVC:
//   models/       llamadas a la API (los datos)
//   views/        funciones que arman el HTML a partir de los datos
//   controllers/  piden datos al modelo, muestran la vista y responden a los botones
//   core/         piezas compartidas (formato, campos, ventanas, estado de la sesión)
// El servidor revisa los permisos en cada petición: esta página no decide nada de seguridad.
import { setSession, can, session } from './core/state.js';
import { STATUS } from './core/format.js';
import { busy, formData } from './core/ui.js';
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
import * as agreements from './controllers/agreements.js';

const $ = (id) => document.getElementById(id);

// Secciones del menú: permiso que exige y controlador de la lista y de la ficha (#/sección/id).
const SECTIONS = [
    { id: 'panel', label: 'Resumen', permission: 'catalog', list: dashboard.show },
    { id: 'cursos', label: 'Cursos y clases', permission: 'catalog', list: courses.index, detail: courses.show },
    { id: 'escuelas', label: 'Escuelas y rutas', permission: 'catalog', list: schools.index },
    { id: 'archivos', label: 'Imágenes, videos y logos', permission: 'catalog', list: media.index },
    { id: 'blog', label: 'Blog', permission: 'blog', list: blog.index },
    { id: 'personas', label: 'Personas', permission: 'users', list: users.index, detail: users.show },
    { id: 'pedidos', label: 'Pedidos', permission: 'sales', list: sales.orders },
    { id: 'cupones', label: 'Cupones', permission: 'sales', list: sales.coupons },
    { id: 'convenios', label: 'Convenios y becas', permission: 'sales', list: agreements.index },
    { id: 'interesados', label: 'Interesados', permission: 'leads', list: leads.index },
    { id: 'mensajes', label: 'Mensajes', permission: 'feedback', list: site.feedback },
    { id: 'ajustes', label: 'Ajustes del sitio', permission: 'settings', list: site.settings },
    { id: 'registro', label: 'Registro de cambios', permission: 'audit', list: site.audit }
];

let counts = {};

const renderNav = (current) => { $('adm-nav').innerHTML = navigation(SECTIONS.filter((section) => can(section.permission)), current, counts); };

async function updateBadge() {
    if (!can('feedback')) return;
    try { counts = { mensajes: await Feedback.countNew() }; } catch { /* no es grave */ }
    renderNav(currentSection());
}

const currentSection = () => location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[0] || 'panel';

async function route() {
    const [name = 'panel', id] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/').map(decodeURIComponent);
    const query = new URLSearchParams(location.hash.split('?')[1] ?? '');
    if (name === 'logos') { location.hash = '#/archivos?tipo=logos'; return; }
    const section = SECTIONS.find((item) => item.id === (name || 'panel'));
    renderNav(section?.id);
    if (!section || !can(section.permission)) { location.hash = '#/panel'; return; }

    // Contenedor nuevo en cada vista: así no se acumulan los eventos de vistas anteriores.
    const el = $('adm-main').cloneNode(false);
    el.innerHTML = loading();
    $('adm-main').replaceWith(el);
    try {
        const controller = id && section.detail ? section.detail : section.list;
        await controller({ el, id, query, updateBadge });
        document.title = `${section.label} | Administración Solara`;
        el.querySelector('h1')?.focus({ preventScroll: true });
    } catch (error) {
        if (error?.status === 401) return showLogin('Tu sesión terminó. Vuelve a entrar.');
        el.innerHTML = loadError(error?.message);
        el.querySelector('#adm-retry').addEventListener('click', route);
    }
}

function showLogin(message = '') {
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
    route();
}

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

$('adm-logout').addEventListener('click', async () => {
    await Auth.logout().catch(() => {});
    showLogin('Cerraste sesión.');
});
window.addEventListener('hashchange', route);
window.addEventListener('adm:refresh', route);
window.addEventListener('adm:unauthorized', (event) => showLogin(event.detail));

// Demostración: «admin.html?demo=admin» o «?demo=editor» (enlaces de la página de acceso) entra directo.
const demoRole = new URLSearchParams(location.search).get('demo');
if (!environment.backend && ['admin', 'editor'].includes(demoRole)) {
    await Auth.demo(demoRole);
    history.replaceState(null, '', location.pathname + '#/panel');
}
start();
