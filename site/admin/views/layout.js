// Vistas del marco del panel: menú lateral, acceso y error al cargar.
import { adminAddress } from '../../js/addresses.js';
import { esc, plural, STATUS } from '../core/format.js';
import { field, head, avatar, listLoading } from '../core/html.js';
import { icon } from '../core/icons.js';
import { tr, lang, pick } from '../core/language.js';

// Lo que espera en cada sección: el número dice de qué.
const COUNTS = { tareas: tr(['pendiente', 'pendientes'], ['to do', 'to do']), entregas: tr(['por revisar', 'por revisar'], ['to review', 'to review']), chat: tr(['sin responder', 'sin responder'], ['waiting for a reply', 'waiting for a reply']), llamadas: tr(['por confirmar', 'por confirmar'], ['to confirm', 'to confirm']), mensajes: tr(['por atender', 'por atender'], ['to handle', 'to handle']) };
// `short`: el nombre corto de una sección que en el menú ocuparía dos renglones.
const navLink = ({ id, label, short }, current, counts) => `<a href="${adminAddress(`#/${id}`)}" ${id === current ? 'aria-current="page"' : ''}>${icon(id)}<span${short ? ` title="${esc(label)}"` : ''}>${esc(short ?? label)}</span>${counts[id] ? `<span class="adm-count" aria-label="${plural(counts[id], ...(COUNTS[id] ?? COUNTS.mensajes))}">${counts[id]}</span>` : ''}</a>`;

// Menú por grupos, en el orden de las secciones. Un grupo sin secciones para esta cuenta no aparece.
export const navigation = (sections, current, counts = {}) => [...new Set(sections.map((section) => section.group))].map((group, index) => {
    const links = sections.filter((section) => section.group === group).map((section) => navLink(section, current, counts)).join('');
    return group ? `<div class="adm-nav-group" role="group" aria-labelledby="nav-group-${index}"><p id="nav-group-${index}">${esc(group)}</p>${links}</div>` : links;
}).join('');

// Idioma del panel, con el inglés primero. Cada opción va escrita en su idioma, para que la encuentre quien no entiende el otro.
// Sale igual para administración y colaboradores: en el menú y en la página de acceso. Lo atiende changeLanguage, en app.js.
export const languageSwitch = () => `<div class="adm-lang" role="group" aria-label="${tr('Idioma del panel', 'Panel language')}">${[['en', 'English'], ['es', 'Español']].map(([key, name]) => `<button type="button" data-language="${key}" lang="${key}" aria-pressed="${key === lang()}">${name}</button>`).join('')}</div>`;

export const loginForm = (message = '') => `<form class="adm-login" id="adm-login" novalidate>${languageSwitch()}<h1>${tr('Administración de Solara', 'Solara Admin')}</h1><p class="adm-muted">${tr('Entra con una cuenta de administrador o colaborador.', 'Sign in with an administrator or collaborator account.')}</p>
    ${field('email', tr('Correo', 'Email'), '', { type: 'email', required: true, attrs: 'autocomplete="username" autofocus' })}${field('password', tr('Contraseña', 'Password'), '', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}
    <p class="adm-error" role="alert">${esc(message)}</p><button class="adm-btn" type="submit">${tr('Entrar', 'Sign in')}</button><a class="adm-link adm-small" href="./">${tr('Volver al sitio', 'Back to the site')}</a></form>`;

// Aviso del entorno (los textos vienen de site/js/environment.js).
export const environmentBanner = (banner) => (banner ? `<aside class="env-banner is-${banner.tone}" aria-label="${tr('Aviso del entorno', 'Environment notice')}"><strong>${esc(pick(banner.title))}</strong><span>${esc(pick(banner.text))}</span></aside>` : '');

// En la demostración (GitHub Pages) se entra con una cuenta de ejemplo, sin contraseña. Los cambios
// se guardan solo en este navegador.
export const demoLogin = (message = '') => `<div class="adm-login" id="adm-demo-login">${languageSwitch()}<h1>${tr('Administración de Solara', 'Solara Admin')}</h1>
    <p>${tr('Versión de demostración: prueba el panel con datos de ejemplo. Lo que cambies se guarda solo en este navegador: no toca datos reales ni cambia lo que se ve en el sitio.', 'Demo version: try the panel with sample data. Whatever you change is saved only in this browser: it doesn’t touch real data or change what people see on the site.')}</p>
    <div class="adm-demo-accounts">
        <button class="adm-btn" type="button" data-demo-role="admin">${tr('Entrar como administrador', 'Sign in as administrator')}<small>admin@demo.solara · ${tr('controla todo', 'controls everything')}</small></button>
        <button class="adm-btn ghost" type="button" data-demo-role="editor">${tr('Entrar como colaborador', 'Sign in as collaborator')}<small>colaborador@demo.solara · ${tr('cursos, tareas, archivos, blog, llamadas, chat, notificaciones y mensajes (sin precios ni ventas)', 'courses, assignments, files, blog, calls, chat, notifications and messages (no prices or sales)')}</small></button>
    </div>
    <p class="adm-error" role="alert">${esc(message)}</p>
    <button class="adm-link adm-small" type="button" id="adm-demo-reset">${tr('Volver a los datos de ejemplo del principio', 'Go back to the original sample data')}</button>
    <a class="adm-link adm-small" href="./">${tr('Volver al sitio', 'Back to the site')}</a></div>`;

// Una sección que existe pero que esta cuenta no puede abrir: por un enlace de otra persona o uno guardado.
export const noAccess = (label) => `${head(label)}<div class="adm-card adm-no-access">${icon('candado')}<div><h2>${tr('Tu cuenta no puede abrir esta sección', 'Your account can’t open this section')}</h2>
    <p>${tr(`«${esc(label)}» es solo para la administración. Si la necesitas para tu trabajo, pídele a una persona administradora lo que te haga falta o que cambie el permiso de tu cuenta.`, `“${esc(label)}” is for administrators only. If you need it for your work, ask an administrator for what you need, or to change your account’s role.`)}</p>
    <a class="adm-btn" href="#/overview">${tr('Volver al inicio', 'Back to the overview')}</a></div></div>`;

// Quién está conectado y con qué permiso. Abre «Mi cuenta» (controllers/passwords.js).
export const accountBadge = (user) => `<button class="adm-account" type="button" data-account>${avatar(user.name)}<span><strong>${esc(user.name)}</strong><span class="adm-role">${esc(STATUS[user.role][0])}</span><span class="adm-account-open">${tr('Mi cuenta', 'My account')}</span></span></button>`;

export const loading = (title) => listLoading(title);

export const loadError = (message) => `${head(tr('No se pudo cargar', 'It could not be loaded'))}<div class="adm-card"><p>${esc(message ?? tr('Error desconocido.', 'Unknown error.'))}</p><button class="adm-btn" type="button" id="adm-retry">${tr('Reintentar', 'Try again')}</button></div>`;
