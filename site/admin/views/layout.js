// Vistas del marco del panel: menú lateral, acceso y error al cargar.
import { esc } from '../core/format.js';
import { field, head } from '../core/html.js';

export const navigation = (sections, current, counts = {}) => sections.map(({ id, label }) => `<a href="#/${id}" ${id === current ? 'aria-current="page"' : ''}><span>${esc(label)}</span>${counts[id] ? `<span class="adm-count" aria-label="${counts[id]} nuevos">${counts[id]}</span>` : ''}</a>`).join('');

export const loginForm = (message = '') => `<form class="adm-login" id="adm-login" novalidate><h1>Administración de Solara</h1><p class="adm-muted">Entra con una cuenta de administrador o editor.</p>
    ${field('email', 'Correo', '', { type: 'email', required: true, attrs: 'autocomplete="username" autofocus' })}${field('password', 'Contraseña', '', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}
    <p class="adm-error" role="alert">${esc(message)}</p><button class="adm-btn" type="submit">Entrar</button><a class="adm-link adm-small" href="./">Volver al sitio</a></form>`;

export const loading = () => '<p class="adm-muted">Cargando…</p>';

export const loadError = (message) => `${head('No se pudo cargar')}<div class="adm-card"><p>${esc(message ?? 'Error desconocido.')}</p><button class="adm-btn" type="button" id="adm-retry">Reintentar</button></div>`;
