// Vistas del marco del panel: menú lateral, acceso y error al cargar.
import { esc } from '../core/format.js';
import { field, head } from '../core/html.js';

export const navigation = (sections, current, counts = {}) => sections.map(({ id, label }) => `<a href="#/${id}" ${id === current ? 'aria-current="page"' : ''}><span>${esc(label)}</span>${counts[id] ? `<span class="adm-count" aria-label="${counts[id]} nuevos">${counts[id]}</span>` : ''}</a>`).join('');

export const loginForm = (message = '') => `<form class="adm-login" id="adm-login" novalidate><h1>Administración de Solara</h1><p class="adm-muted">Entra con una cuenta de administrador o editor.</p>
    ${field('email', 'Correo', '', { type: 'email', required: true, attrs: 'autocomplete="username" autofocus' })}${field('password', 'Contraseña', '', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}
    <p class="adm-error" role="alert">${esc(message)}</p><button class="adm-btn" type="submit">Entrar</button><a class="adm-link adm-small" href="./">Volver al sitio</a></form>`;

// Aviso del entorno (los textos vienen de site/environment.js). El panel está solo en español.
export const environmentBanner = (banner) => (banner ? `<div class="env-banner is-${banner.tone}" role="note"><strong>${esc(banner.title[0])}</strong><span>${esc(banner.text[0])}</span></div>` : '');

// En la demostración (GitHub Pages) no hay servidor: el panel no puede funcionar.
export const demoNotice = () => `<div class="adm-login"><h1>Administración de Solara</h1>
    <p>El panel necesita el servidor y la base de datos, así que no está disponible en la versión de demostración.</p>
    <p class="adm-muted">Para usarlo, inicia el servidor en tu computadora (<code>npm run server:dev</code>) y abre http://127.0.0.1:8787/admin.</p>
    <a class="adm-link adm-small" href="./">Volver al sitio</a></div>`;

export const loading = () => '<p class="adm-muted">Cargando…</p>';

export const loadError = (message) => `${head('No se pudo cargar')}<div class="adm-card"><p>${esc(message ?? 'Error desconocido.')}</p><button class="adm-btn" type="button" id="adm-retry">Reintentar</button></div>`;
