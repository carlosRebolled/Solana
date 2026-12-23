// Vistas del marco del panel: menú lateral, acceso y error al cargar.
import { esc, plural } from '../core/format.js';
import { field, head } from '../core/html.js';

export const navigation = (sections, current, counts = {}) => sections.map(({ id, label }) => `<a href="#/${id}" ${id === current ? 'aria-current="page"' : ''}><span>${esc(label)}</span>${counts[id] ? `<span class="adm-count" aria-label="${plural(counts[id], 'nuevo', 'nuevos')}">${counts[id]}</span>` : ''}</a>`).join('');

export const loginForm = (message = '') => `<form class="adm-login" id="adm-login" novalidate><h1>Administración de Solara</h1><p class="adm-muted">Entra con una cuenta de administrador o editor.</p>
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
        <button class="adm-btn ghost" type="button" data-demo-role="editor">Entrar como colaborador<small>colaborador@demo.solara · cursos, archivos, escuelas, blog y mensajes (sin precios)</small></button>
    </div>
    <p class="adm-error" role="alert">${esc(message)}</p>
    <button class="adm-link adm-small" type="button" id="adm-demo-reset">Volver a los datos de ejemplo del principio</button>
    <a class="adm-link adm-small" href="./">Volver al sitio</a></div>`;

export const loading = () => '<p class="adm-muted">Cargando…</p>';

export const loadError = (message) => `${head('No se pudo cargar')}<div class="adm-card"><p>${esc(message ?? 'Error desconocido.')}</p><button class="adm-btn" type="button" id="adm-retry">Reintentar</button></div>`;
