// Vistas del marco del panel: menú lateral, acceso y error al cargar.
import { esc, plural, STATUS } from '../core/format.js';
import { field, head, avatar, listLoading } from '../core/html.js';
import { icon } from '../core/icons.js';

// Lo que espera en cada sección: el número dice de qué.
const COUNTS = { chat: ['sin responder', 'sin responder'], mensajes: ['nuevo', 'nuevos'] };
const navLink = ({ id, label }, current, counts) => `<a href="#/${id}" ${id === current ? 'aria-current="page"' : ''}>${icon(id)}<span>${esc(label)}</span>${counts[id] ? `<span class="adm-count" aria-label="${plural(counts[id], ...(COUNTS[id] ?? COUNTS.mensajes))}">${counts[id]}</span>` : ''}</a>`;

// Menú por grupos, en el orden de las secciones. Un grupo sin secciones para esta cuenta no aparece.
export const navigation = (sections, current, counts = {}) => [...new Set(sections.map((section) => section.group))].map((group, index) => {
    const links = sections.filter((section) => section.group === group).map((section) => navLink(section, current, counts)).join('');
    return group ? `<div class="adm-nav-group" role="group" aria-labelledby="nav-group-${index}"><p id="nav-group-${index}">${esc(group)}</p>${links}</div>` : links;
}).join('');

export const loginForm = (message = '') => `<form class="adm-login" id="adm-login" novalidate><h1>Administración de Solara</h1><p class="adm-muted">Entra con una cuenta de administrador o colaborador.</p>
    ${field('email', 'Correo', '', { type: 'email', required: true, attrs: 'autocomplete="username" autofocus' })}${field('password', 'Contraseña', '', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}
    <p class="adm-error" role="alert">${esc(message)}</p><button class="adm-btn" type="submit">Entrar</button><a class="adm-link adm-small" href="./">Volver al sitio</a></form>`;

// Aviso del entorno (los textos vienen de site/js/environment.js). El panel está solo en español.
export const environmentBanner = (banner) => (banner ? `<aside class="env-banner is-${banner.tone}" aria-label="Aviso del entorno"><strong>${esc(banner.title[0])}</strong><span>${esc(banner.text[0])}</span></aside>` : '');

// En la demostración (GitHub Pages) se entra con una cuenta de ejemplo, sin contraseña. Los cambios
// se guardan solo en este navegador.
export const demoLogin = (message = '') => `<div class="adm-login" id="adm-demo-login"><h1>Administración de Solara</h1>
    <p>Versión de demostración: prueba el panel con datos de ejemplo. Lo que cambies se guarda solo en este navegador: no toca datos reales ni cambia lo que se ve en el sitio.</p>
    <div class="adm-demo-accounts">
        <button class="adm-btn" type="button" data-demo-role="admin">Entrar como administrador<small>admin@demo.solara · controla todo</small></button>
        <button class="adm-btn ghost" type="button" data-demo-role="editor">Entrar como colaborador<small>colaborador@demo.solara · cursos, archivos, blog, chat, notificaciones y mensajes (sin precios ni ventas)</small></button>
    </div>
    <p class="adm-error" role="alert">${esc(message)}</p>
    <button class="adm-link adm-small" type="button" id="adm-demo-reset">Volver a los datos de ejemplo del principio</button>
    <a class="adm-link adm-small" href="./">Volver al sitio</a></div>`;

// Una sección que existe pero que esta cuenta no puede abrir: por un enlace de otra persona o uno guardado.
export const noAccess = (label) => `${head(label)}<div class="adm-card adm-no-access">${icon('candado')}<div><h2>Tu cuenta no puede abrir esta sección</h2>
    <p>«${esc(label)}» es solo para la administración. Si la necesitas para tu trabajo, pídele a una persona administradora lo que te haga falta o que cambie el permiso de tu cuenta.</p>
    <a class="adm-btn" href="#/panel">Volver al inicio</a></div></div>`;

// Quién está conectado y con qué permiso.
export const accountBadge = (user) => `${avatar(user.name)}<span><strong>${esc(user.name)}</strong><span class="adm-role">${esc(STATUS[user.role][0])}</span></span>`;

export const loading = (title) => listLoading(title);

export const loadError = (message) => `${head('No se pudo cargar')}<div class="adm-card"><p>${esc(message ?? 'Error desconocido.')}</p><button class="adm-btn" type="button" id="adm-retry">Reintentar</button></div>`;
