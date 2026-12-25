// «Dónde tienes tu cuenta abierta», en el perfil: los navegadores con la sesión abierta y cómo cerrarlos. Solo con servidor:
// en la demostración no hay cuentas ni otros aparatos.
import { backend, account } from './data.js';
import { api } from './backend.js';
import { $, tr, esc } from './ui.js';
import { ask } from './ask.js';
import { dayKey } from './campus-activity.js';
import { day } from './campus-kit.js';
import { working } from './feel.js';

const KINDS = {
    computer: '<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M8.5 20.5h7M12 16.5v4"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
    tablet: '<rect x="4.5" y="3" width="15" height="18" rx="2"/><path d="M11 18h2"/>'
};
const icon = (kind) => `<svg class="cp-icon" viewBox="0 0 24 24" aria-hidden="true">${KINDS[kind] ?? KINDS.computer}</svg>`;

let sessions = null; // null hasta que llegan
let failed = '';
let all = false; // se ven todas o solo las primeras
const FIRST = 5;
let toast = () => {};

const nameOf = (row) => [row.browser ?? tr('Navegador sin identificar', 'Unidentified browser'), row.system && tr(`en ${row.system}`, `on ${row.system}`)].filter(Boolean).join(' ');
// El servidor anota la última actividad como mucho una vez por hora: se dice el día, no los minutos.
function lastUse(row) {
    if (row.current) return tr('Este navegador, abierto ahora', 'This browser, open now');
    const key = dayKey(new Date(row.lastSeenAt));
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return `${tr('Última actividad:', 'Last activity:')} ${key === dayKey() ? tr('hoy', 'today') : key === dayKey(yesterday) ? tr('ayer', 'yesterday') : day(key)}`;
}
function list() {
    if (failed) return `<p class="muted" role="status">${esc(failed)}</p><p><button class="btn btn-outline btn-small" type="button" data-sessions-retry>${tr('Volver a intentarlo', 'Try again')}</button></p>`;
    if (!sessions) return `<p class="muted" role="status">${tr('Consultando…', 'Checking…')}</p>`;
    const others = sessions.filter((row) => !row.current);
    return `<ul class="session-list">${(all ? sessions : sessions.slice(0, FIRST)).map((row) => `<li data-current="${row.current}"><span class="session-icon">${icon(row.kind)}</span>
            <div><strong>${esc(nameOf(row))}</strong><small class="muted">${lastUse(row)} · ${tr('entró el', 'signed in on')} ${day(row.createdAt)}</small></div>
            ${row.current ? '' : `<button class="btn btn-outline btn-small" type="button" data-session="${esc(row.id)}">${tr('Cerrar esta sesión', 'Close this session')}<span class="sr-only">: ${esc(nameOf(row))}</span></button>`}</li>`).join('')}</ul>
        ${others.length > 1 ? `<p class="session-actions"><button class="btn btn-outline btn-small" type="button" data-sessions-others>${tr('Cerrar las demás', 'Close all the others')}</button>${!all && sessions.length > FIRST ? `<button class="campus-link-btn" type="button" data-sessions-all>${tr(`Ver las ${sessions.length}`, `Show all ${sessions.length}`)}</button>` : ''}</p>` : ''}
        <p class="profile-hint">${others.length ? tr('El navegador y el sistema son aproximados. Si no reconoces alguna, ciérrala y cambia tu contraseña.', 'Browser and system are approximate. If you don’t recognize one, close it and change your password.')
        : tr('Tu cuenta solo está abierta en este navegador.', 'Your account is only open in this browser.')}</p>`;
}
const paint = () => { if ($('sessions-list')) $('sessions-list').innerHTML = list(); };

let run = 0;
async function load() {
    const mine = ++run;
    try {
        const answer = await api('GET', '/api/me/sessions');
        if (mine !== run) return;
        [sessions, failed] = [Array.isArray(answer?.sessions) ? answer.sessions : [], ''];
    } catch (error) {
        if (mine !== run) return;
        failed = error.message;
    }
    paint();
}

// La tarjeta. Se pide la lista sola cuando la tarjeta ya está en la página.
export function sessionsCard() {
    if (!backend || !account.user) return '';
    setTimeout(() => { if ($('sessions-list')) load(); }, 0);
    return `<section class="campus-box profile-card" id="sessions-card" aria-labelledby="sessions-title">
        <div class="profile-card-head"><h2 id="sessions-title" tabindex="-1">${tr('Dónde tienes tu cuenta abierta', 'Where your account is open')}</h2>
            <p class="profile-hint">${tr('Los navegadores en los que entraste y no has cerrado la sesión.', 'The browsers where you signed in and have not signed out.')}</p></div>
        <div id="sessions-list">${list()}</div></section>`;
}

async function close(button, path, done) {
    const ready = working(button, tr('Cerrando…', 'Closing…'));
    try {
        await api('DELETE', path);
        toast(done, { tone: 'done' });
    } catch (error) {
        toast(esc(error.message), { tone: 'error' });
    }
    await load();
    ready();
    $('sessions-title')?.focus();
}
export function setupSessions(tools) {
    if (!backend) return;
    toast = tools.toast;
    document.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-session], [data-sessions-others], [data-sessions-all], [data-sessions-retry]');
        if (!button) return;
        if ('sessionsAll' in button.dataset) { all = true; paint(); $('sessions-list').querySelectorAll('[data-session]')[FIRST - 1]?.focus(); return; }
        if ('sessionsRetry' in button.dataset) { failed = ''; paint(); await load(); $('sessions-title')?.focus(); return; }
        if (button.dataset.session) { await close(button, `/api/me/sessions/${encodeURIComponent(button.dataset.session)}`, tr('Sesión cerrada.', 'Session closed.')); return; }
        const others = sessions.filter((row) => !row.current).length;
        if (await ask({ icon: 'leave', title: tr(`¿Cerrar las otras ${others} sesiones?`, `Close the other ${others} sessions?`), text: tr('En esos aparatos habrá que entrar de nuevo. Aquí sigues dentro.', 'You will have to sign in again on those devices. You stay signed in here.'), options: [{ value: true, label: tr('Cerrar las demás', 'Close the others') }] })) {
            await close(button, '/api/me/sessions', tr('Se cerraron las demás sesiones.', 'The other sessions were closed.'));
        }
    });
}
