// Bandeja de notificaciones del campus: la campana con su ventana, la sección #notifications y las filas de «Lo nuevo» en
// Inicio. Con servidor, las guarda la cuenta (server/src/controllers/NotificationController.js); en la demostración salen de
// lo que se hizo en este navegador (campus-inbox-demo.js). Aquí van las filas, los estados y las acciones de las tres.
import { linkAddress } from './addresses.js';
import { $, tr, esc, lang, getSession, onLanguage } from './ui.js';
import { backend, account } from './data.js';
import { api, isExpired, setUnread, tellOtherTabs, refreshAccount, INBOX_SEEN } from './backend.js';
import { inTeam } from './campus-space.js';
import { launchText } from './course-sale.js';
import { dayKey } from './campus-activity.js';
import { popsUp, popupGroup, popupsButton, setupPopups } from './campus-popups.js';
import { demoInbox, onDemoInbox, setupDemoInbox } from './campus-inbox-demo.js';

const PANEL = 8; // cuántas muestra la ventana de la campana
const EVERY = 60_000;
const ICON_OF = {
    notice: 'megaphone', news: 'megaphone', answer: 'chat', reply: 'chat', chat: 'chat', course_open: 'book', course_date: 'calendar', course_available: 'cap', lessons: 'playFill', access: 'book',
    access_removed: 'lock', scholarship: 'cap', certificate: 'award', certificate_revoked: 'award', certificate_restored: 'award', purchase: 'card', payment_failed: 'card', refund: 'cash',
    credits: 'coin', referral: 'coin', password: 'shield', welcome: 'bell', opens: 'calendar', week: 'flag', profile: 'pencil',
    call_confirmed: 'calendar', call_changed: 'calendar', call_proposed: 'calendar', call_cancelled: 'calendar', call_today: 'calendar',
    assignment: 'book', assignment_due: 'calendar', assignment_graded: 'award', assignment_returned: 'chat'
};

let tools = null; // { icon, ago, toast, inboxChanged }
let filter = 'all';
let target = ''; // la que se abrió con #notifications/<id>
let opener = null; // la campana que abrió la ventana
// Todas las que se conocen y, por filtro, en qué orden van. `phase`: 'idle', 'loading', 'ready' o 'failed'.
const items = new Map();
const emptyPage = () => ({ ids: [], next: null, phase: 'idle', more: '' });
const pages = { all: emptyPage(), unread: emptyPage(), team: emptyPage(), courses: emptyPage(), account: emptyPage() };
let counts = { total: 0, unread: 0, team: 0, courses: 0, account: 0 };
// Cambios que se están enviando: lo que se pidió antes de ellos ya no vale.
let sending = 0;
let edits = 0;

const remote = {
    list: ({ filter: name = 'all', before = '' } = {}) => {
        const query = new URLSearchParams([...(name === 'all' ? [] : [['filter', name]]), ...(before ? [['before', before]] : [])]).toString();
        return api('GET', `/api/me/notifications${query ? `?${query}` : ''}`, undefined, { timeout: 15_000 });
    },
    // Con `keepalive` se guarda aunque el enlace lleve a otra página.
    setRead: (id, read) => api('PUT', `/api/me/notifications/${encodeURIComponent(id)}`, { read }, { keepalive: true }),
    restore: (id, read) => api('PUT', `/api/me/notifications/${encodeURIComponent(id)}`, { hidden: false, read }),
    hide: (id) => api('DELETE', `/api/me/notifications/${encodeURIComponent(id)}`),
    readAll: (until) => api('POST', '/api/me/notifications/read', { until })
};
const source = backend ? remote : demoInbox;

// ── Datos ──────────────────────────────────────────────────────────────────────────────────
const newestFirst = (a, b) => { const [x, y] = [items.get(a), items.get(b)]; return x.date === y.date ? (a < b ? 1 : -1) : x.date < y.date ? 1 : -1; };
const matches = (item, name) => name === 'all' || (name === 'unread' ? !item.read : item.group === name);
const visible = () => pages.all.ids.map((id) => items.get(id)).filter((item) => item && !item.deleted);
export const latestNotices = (limit = 3) => visible().slice(0, limit);
// Si ya se sabe qué hay en la bandeja (o que no se pudo saber): antes, Inicio no dice nada de más.
export const inboxSettled = () => ['ready', 'failed'].includes(pages.all.phase);

function setCounts(next) {
    counts = Object.fromEntries(Object.keys(counts).map((key) => [key, Math.max(0, Number(next?.[key]) || 0)]));
    setUnread(counts.unread);
}
function shift(item, by) {
    setCounts({ ...counts, total: counts.total + by, [item.group]: (counts[item.group] ?? 0) + by, unread: counts.unread + (item.read ? 0 : by) });
}

// La primera página que acaba de llegar, sobre lo que ya se tenía: entran las nuevas, se quitan las que ya no están (se
// borraron en otra pestaña o el equipo las retiró) y se conserva lo que se había pedido más atrás. Devuelve las nuevas.
function merge({ notifications, counts: totals, next }) {
    const fresh = notifications.filter((row) => !items.has(row.id));
    const now = new Set(notifications.map((row) => row.id));
    const last = notifications.at(-1);
    const gone = pages.all.ids.filter((id) => { const item = items.get(id); return !now.has(id) && !item.deleted && (!next || item.date > last.date); });
    for (const row of notifications) items.set(row.id, row);
    const older = pages.all.ids.some((id) => !now.has(id) && !gone.includes(id) && last && items.get(id).date < last.date);
    pages.all = { ...pages.all, ids: [...new Set([...pages.all.ids, ...now])].filter((id) => !gone.includes(id)).sort(newestFirst), next: older ? pages.all.next : next, phase: 'ready' };
    for (const [name, page] of Object.entries(pages)) {
        if (name === 'all' || page.phase !== 'ready') continue;
        page.ids = [...page.ids, ...fresh.filter((row) => matches(row, name)).map((row) => row.id)].filter((id) => !gone.includes(id)).sort(newestFirst);
    }
    for (const id of gone) items.delete(id);
    setCounts(totals);
    return fresh;
}

let checking = null;
let checkedAt = 0;
// Pregunta si hay algo nuevo. Si no se puede, se calla: se vuelve a intentar solo, y la sección ofrece reintentar.
export function checkInbox() {
    if (!tools || (backend && account.user?.waiting)) return Promise.resolve();
    checking ??= (async () => {
        const first = pages.all.phase !== 'ready';
        const before = edits;
        checkedAt = Date.now();
        if (first && pages.all.phase !== 'loading') { pages.all.phase = 'loading'; paint(); }
        try {
            const result = await source.list();
            if (!Array.isArray(result?.notifications)) throw new Error('sin lista');
            if (first || (!sending && before === edits)) announce(merge(result), first);
        } catch {
            if (first) pages.all.phase = 'failed';
        }
        checking = null;
        paint();
    })();
    return checking;
}

async function loadPage(name, { more = false } = {}) {
    const page = pages[name];
    if (name === 'all' && !more) return checkInbox();
    if (page.phase === 'loading' || page.more === 'loading') return;
    if (more) page.more = 'loading'; else page.phase = 'loading';
    paint();
    let first = null;
    try {
        const result = await source.list({ filter: name, before: more ? page.next : '' });
        for (const row of result.notifications) if (!items.get(row.id)?.deleted) items.set(row.id, row);
        first = result.notifications.find((row) => !page.ids.includes(row.id))?.id;
        Object.assign(page, { ids: [...new Set([...page.ids, ...result.notifications.map((row) => row.id)])].sort(newestFirst), next: result.next, phase: 'ready', more: '' });
        if (!sending) setCounts(result.counts);
    } catch {
        if (more) page.more = 'failed'; else page.phase = 'failed';
    }
    paint();
    // El botón se movió: el foco sigue en la primera que se agregó.
    if (more && first) rowLink(first)?.focus();
}

// Un cambio se ve de inmediato; si el servidor no lo acepta, se deshace y se dice.
async function send(run, undo) {
    sending += 1;
    edits += 1;
    try {
        const result = await run();
        if (sending === 1 && Number.isInteger(result?.unread)) setCounts({ ...counts, unread: result.unread });
        tellOtherTabs();
        return true;
    } catch (error) {
        undo?.();
        paint();
        tools.toast(esc(error.status === 404 ? tr('Esa notificación ya no está.', 'That notification is no longer there.') : error.message), { tone: 'error' });
        if (error.status === 404) setTimeout(checkInbox, 0);
        return false;
    } finally { sending -= 1; }
}

function setRead(id, read) {
    const item = items.get(id);
    if (!item || item.read === read) return;
    const apply = (value) => { shift(item, -1); item.read = value; shift(item, 1); paint(); };
    apply(read);
    send(() => source.setRead(id, read), () => { if (items.get(id)) apply(!read); });
}
async function remove(id) {
    const item = items.get(id);
    if (!item) return;
    shift(item, -1);
    item.deleted = true;
    paint();
    say(tr('Notificación borrada.', 'Notification deleted.'));
    $('campus-main').querySelector(`[data-inbox-undo="${CSS.escape(id)}"]`)?.focus();
    await send(() => source.hide(id), () => { item.deleted = false; shift(item, 1); });
}
async function undo(id) {
    const item = items.get(id);
    if (!item?.deleted) return;
    item.deleted = false;
    shift(item, 1);
    paint();
    say(tr('La notificación volvió a la lista.', 'The notification is back in the list.'));
    rowLink(id)?.focus();
    await send(() => source.restore(id, item.read), () => { shift(item, -1); item.deleted = true; });
}
async function readAll() {
    const until = visible()[0]?.id;
    if (!until) return;
    const changed = visible().filter((item) => !item.read);
    const before = counts;
    for (const item of items.values()) item.read = true;
    setCounts({ ...counts, unread: 0 });
    paint();
    say(tr('Todas quedaron como leídas.', 'All marked as read.'));
    // El botón ya no hace falta: el foco pasa al título de donde se tocó.
    (panel().open ? $('inbox-title') : $('view-title'))?.focus();
    await send(() => source.readAll(until), () => { for (const item of changed) item.read = false; setCounts(before); });
}

// ── Avisos de lo que llega ──
// Hasta qué fecha ya se avisó en este navegador, para no repetirlo en otra pestaña ni al volver a cargar.
const seenKey = () => `${account.user?.id ?? 'demo'}|`;
function lastSeen() { try { const saved = localStorage.getItem(INBOX_SEEN) ?? ''; return saved.startsWith(seenKey()) ? saved.slice(seenKey().length) : ''; } catch { return ''; } }
function announce(fresh, first) {
    const seen = lastSeen();
    const top = visible()[0]?.date ?? '';
    if (top > seen) try { localStorage.setItem(INBOX_SEEN, seenKey() + top); } catch { /* sin almacenamiento: se avisa en cada pestaña */ }
    if (first) return;
    const arrived = fresh.filter((item) => !item.read && item.date > seen);
    // Las respuestas del chat las anuncia el chat: solo hace falta ponerlo al día.
    if (backend && arrived.some((item) => item.kind === 'chat')) refreshAccount().catch(() => { /* se pone al día al volver */ });
    const list = arrived.filter((item) => item.kind !== 'chat');
    if (!list.length) return;
    // Lo que la persona pidió que no salte en pantalla llega igual a la bandeja, y se dice en voz alta si la tiene abierta.
    if (!panel().open && !inSection()) list.splice(0, list.length, ...list.filter((item) => !popupGroup(item) || popsUp(popupGroup(item))));
    if (!list.length) return;
    const text = list.length === 1 ? textOf(list[0]).title : tr(`Tienes ${list.length} notificaciones nuevas.`, `You have ${list.length} new notifications.`);
    // Con la bandeja a la vista ya se ve llegar: solo se dice en voz alta.
    if (panel().open || inSection()) { setTimeout(() => say(`${tr('Nueva notificación', 'New notification')}: ${text}`), 0); return; }
    const [only] = list;
    const link = list.length === 1 ? `<a href="${esc(hrefOf(only))}" data-inbox-open="${esc(only.id)}">${esc(text)}</a>` : `<a href="#notifications">${esc(text)}</a>`;
    tools.toast(link, { tone: 'bell', key: 'bandeja', title: tr('Nueva notificación', 'New notification'), seconds: 10, kinds: list.map((item) => item.kind) });
}

// ── Lo que se ve ───────────────────────────────────────────────────────────────────────────
const panel = () => $('campus-inbox');
const inSection = () => Boolean($('inbox-section'));
const rowLink = (id) => ($('inbox-section') ?? panel()).querySelector(`[data-id="${CSS.escape(id)}"] .inbox-title a`);
const textOf = (item) => (lang() === 'en' ? { title: item.titleEn || item.titleEs, body: item.bodyEn || item.bodyEs } : { title: item.titleEs, body: item.bodyEs });
// Solo secciones del campus (#…) o páginas de este mismo sitio. Sin enlace, se abre el mensaje en la bandeja.
function hrefOf(item) {
    const link = linkAddress(item.link)?.replace(/^\.\/campus\.html(?=#)/, '') ?? '';
    return /^(#[\w%/.-]+|\.\/[\w-]+\.html([?#][\w%/.=&-]*)?)$/.test(link) ? link : `#notifications/${encodeURIComponent(item.id)}`;
}
const locale = () => tr('es-CR', 'en-US');
const dayStart = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const daysAgo = (date) => Math.round((dayStart(new Date()) - dayStart(date)) / 864e5);
function when(value) {
    const date = new Date(value);
    if (Date.now() - date < 7 * 864e5) return tools.ago(date.getTime());
    return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }).format(date);
}
// «28 de enero de 2027, 6:30 p. m. (hora de Costa Rica)»
// El calendario pone un aviso con hora en el día de este dispositivo: el enlace va a ese mismo día.
const eventDay = ({ eventOn, eventTime }) => (eventTime ? dayKey(new Date(`${eventOn}T${eventTime}:00-06:00`)) : eventOn);
function eventText({ eventOn, eventTime }) {
    const day = launchText(eventOn, lang());
    if (!eventTime) return day;
    const time = new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).format(new Date(`${eventOn}T${eventTime}`));
    return `${day}, ${time} ${tr('(hora de Costa Rica)', '(Costa Rica time)')}`;
}

/** Una fila: en la ventana, en la sección (`full`) y en Inicio. `item.computed`: la calcula Inicio y no se guarda. */
export function inboxRow(item, { full = false, heading = 'h3' } = {}) {
    const { icon } = tools;
    const id = esc(item.id);
    if (item.deleted) return `<li class="inbox-undo" data-id="${id}"><span>${tr('Notificación borrada', 'Notification deleted')}</span><button class="btn btn-outline btn-small" type="button" data-inbox-undo="${id}">${tr('Deshacer', 'Undo')}<span class="sr-only">: ${esc(textOf(item).title)}</span></button></li>`;
    const { title, body } = textOf(item);
    const unread = !item.computed && !item.read;
    const toggle = item.read ? tr('Marcar como no leída', 'Mark as unread') : tr('Marcar como leída', 'Mark as read');
    const date = new Date(item.date);
    const tool = (name, glyph, label, short) => `<button type="button" data-inbox-${name}="${id}" title="${label}" aria-label="${label}: ${esc(title)}">${icon(glyph)}<span class="inbox-tool-text">${short}</span></button>`;
    return `<li class="inbox-item" data-id="${id}" data-kind="${esc(item.kind)}" data-unread="${unread}"${item.computed ? ` data-notice="${id}"` : ''}${full && item.id === target ? ' data-target="true"' : ''}>
        <span class="inbox-icon" aria-hidden="true">${icon(ICON_OF[item.kind] ?? 'bell')}</span>
        <div class="inbox-text">
            <${heading} class="inbox-title">${unread ? `<span class="sr-only">${tr('Sin leer:', 'Unread:')} </span>` : ''}<a href="${esc(item.computed ? item.link : hrefOf(item))}"${item.computed ? '' : ` data-inbox-open="${id}"`}>${esc(title)}</a></${heading}>
            <p class="inbox-message">${esc(body)}</p>
            ${item.eventOn ? `<p class="inbox-event"><a href="#calendar/${esc(eventDay(item))}" aria-label="${tr('Ver en el calendario:', 'See in the calendar:')} ${esc(eventText(item))}">${icon('calendar')}<span>${esc(eventText(item))}</span></a></p>` : ''}
            ${item.computed ? (item.meta ? `<p class="inbox-meta">${esc(item.meta)}</p>` : '') : `<p class="inbox-meta">${item.group === 'team' ? `<strong>${item.sender ? esc(item.sender) : tr('Equipo Solara', 'Solara team')}</strong> <span aria-hidden="true">·</span> ` : ''}<time datetime="${esc(item.date)}" title="${esc(new Intl.DateTimeFormat(locale(), { dateStyle: 'long', timeStyle: 'short' }).format(date))}">${esc(when(item.date))}</time></p>`}
        </div>
        ${item.computed ? '' : `<div class="inbox-tools">${tool('read', item.read ? 'mail' : 'check', toggle, item.read ? tr('No leída', 'Mark unread') : tr('Marcar leída', 'Mark read'))}${full ? tool('delete', 'trash', tr('Borrar', 'Delete'), tr('Borrar', 'Delete')) : ''}</div>`}
    </li>`;
}

const skeleton = () => `<div class="inbox-wait" role="status"><span class="sr-only">${tr('Cargando tus notificaciones…', 'Loading your notifications…')}</span>${'<span class="inbox-wait-row" aria-hidden="true"><span></span><span></span></span>'.repeat(3)}</div>`;
const problem = () => `<div class="inbox-state"><span class="inbox-state-icon" aria-hidden="true">${tools.icon('bell')}</span><p role="alert">${tr('No pudimos cargar tus notificaciones. Revisa tu conexión y vuelve a intentarlo.', 'We couldn’t load your notifications. Check your connection and try again.')}</p>
    <button class="btn btn-primary btn-small" type="button" data-inbox-retry>${tr('Volver a intentarlo', 'Try again')}</button></div>`;
const nothing = (name) => {
    const text = {
        all: tr('Todavía no tienes notificaciones. Aquí verás tus compras, la apertura de tus cursos, las clases nuevas y los mensajes del equipo.', 'You have no notifications yet. Your purchases, course openings, new lessons and messages from the team will appear here.'),
        unread: tr('Estás al día: no tienes nada sin leer.', 'You’re all caught up: nothing unread.'),
        team: tr('El equipo todavía no te escribió. Si tienes una duda, pregúntale por el chat.', 'The team hasn’t written to you yet. If you have a question, ask in the chat.'),
        courses: tr('Aquí te avisaremos cuando abra un curso, haya clases nuevas o se emita un certificado.', 'We’ll let you know here when a course opens, there are new lessons or a certificate is issued.'),
        account: tr('Aquí verás tus compras, tus créditos y los cambios de tu cuenta.', 'Your purchases, credits and account changes will show up here.')
    }[name];
    const link = { all: inTeam() ? ['#courses', tr('Ver mis cursos', 'See my courses')] : ['#catalog', tr('Ver el catálogo', 'Browse the catalog')], team: ['#chat', tr('Abrir el chat', 'Open the chat')] }[name];
    return `<div class="inbox-state"><span class="inbox-state-icon" aria-hidden="true">${tools.icon(name === 'unread' ? 'check' : 'bell')}</span><p>${text}</p>${link ? `<a class="btn btn-outline btn-small" href="${link[0]}">${link[1]}</a>` : ''}</div>`;
};

function panelList() {
    const { phase } = pages.all;
    const list = visible().slice(0, PANEL);
    if (list.length) return `<ol class="inbox-list">${list.map((item) => inboxRow(item)).join('')}</ol>`;
    return phase === 'failed' ? problem() : phase === 'ready' ? nothing('all') : skeleton();
}
const readAllButton = () => (counts.unread ? `<button class="campus-link-btn" type="button" data-inbox-read-all>${tr('Marcar todas como leídas', 'Mark all as read')}</button>` : '');
const panelHtml = () => `<header class="inbox-head"><h2 id="inbox-title" tabindex="-1" autofocus>${tr('Notificaciones', 'Notifications')}</h2>${readAllButton()}
        <button class="campus-icon-btn" type="button" data-inbox-close aria-label="${tr('Cerrar las notificaciones', 'Close notifications')}">${tools.icon('close')}</button></header>
    <div class="inbox-body">${panelList()}</div>
    <a class="inbox-all" href="#notifications">${tr('Ver todas las notificaciones', 'View all notifications')} ${tools.icon('arrow')}</a>`;

const filters = () => [['all', tr('Todas', 'All'), counts.total], ['unread', tr('Sin leer', 'Unread'), counts.unread], ['team', tr('Del equipo', 'From the team'), counts.team], ['courses', tr('Cursos', 'Courses'), counts.courses], ['account', tr('Cuenta', 'Account'), counts.account]];
function sectionList() {
    const page = pages[filter];
    const list = page.ids.map((id) => items.get(id)).filter(Boolean);
    if (!list.length) return page.phase === 'failed' ? problem() : page.phase === 'ready' ? nothing(filter) : skeleton();
    const names = [[0, tr('Hoy', 'Today')], [1, tr('Ayer', 'Yesterday')], [6, tr('Esta semana', 'This week')], [Infinity, tr('Antes', 'Earlier')]];
    const groups = names.map(([limit, name], index) => ({ name, rows: list.filter((item) => { const days = daysAgo(new Date(item.date)); return days <= limit && (index === 0 || days > names[index - 1][0]); }) })).filter((group) => group.rows.length);
    return `${groups.map((group, index) => `<section aria-labelledby="inbox-day-${index}"><h2 class="inbox-day" id="inbox-day-${index}">${group.name}</h2><ol class="inbox-list">${group.rows.map((item) => inboxRow(item, { full: true })).join('')}</ol></section>`).join('')}
        ${page.next ? `<div class="inbox-more">${page.more === 'failed' ? `<p role="alert">${tr('No pudimos traer las anteriores.', 'We couldn’t load the earlier ones.')}</p>` : ''}<button class="btn btn-outline btn-small" type="button" data-inbox-more ${page.more === 'loading' ? 'aria-busy="true"' : ''}>${page.more === 'loading' ? tr('Cargando…', 'Loading…') : tr('Ver anteriores', 'Show earlier')}</button></div>` : ''}`;
}
const sectionHtml = () => `<div class="campus-page-head is-row"><div><h1 id="view-title" tabindex="-1">${tr('Notificaciones', 'Notifications')}</h1>
            <p class="campus-sub">${tr('Lo que te escribe el equipo de Solara y las novedades de tus cursos, tu cuenta y tus pagos.', 'Messages from the Solara team and news about your courses, account and payments.')}${backend ? '' : ` <span class="solo-amplio">${tr('En esta demostración salen de lo que haces en este navegador.', 'In this demo they come from what you do in this browser.')}</span>`}</p></div><div class="inbox-head-actions">${readAllButton()}${popupsButton(tools.icon)}</div></div>
        <div class="campus-chips" id="inbox-filters" role="group" aria-label="${tr('Filtrar las notificaciones', 'Filter notifications')}">${filters().map(([name, label, total]) => `<button type="button" data-inbox-filter="${name}" aria-pressed="${name === filter}">${label} <span>${total}</span></button>`).join('')}</div>
        <div class="campus-box inbox-box">${sectionList()}</div>`;
export const inboxView = () => `<div class="inbox-page" id="inbox-section">${sectionHtml()}</div><p class="sr-only" role="status" data-inbox-live></p>`;

// Después de dibujar la sección: pide lo que falte y, si se llegó a un mensaje (#notifications/<id>), lo muestra.
export function inboxReady(route) {
    target = route.id ?? '';
    if (pages[filter].phase === 'idle' || pages[filter].phase === 'failed' || Date.now() - checkedAt > 5000) loadPage(filter);
    $('inbox-section').drawn = '';
    paint();
    showTarget();
}
function showTarget() {
    if (!target || !inSection() || !items.get(target)) return;
    setRead(target, true);
    setTimeout(() => { const link = rowLink(target); link?.closest('li').scrollIntoView({ block: 'center' }); link?.focus({ preventScroll: true }); }, 0);
}

// Cambia el contenido solo si es distinto, y el foco sigue en lo mismo: la misma acción de la misma notificación.
function swap(box, html) {
    if (!box || box.drawn === html) return;
    const active = box.contains(document.activeElement) ? document.activeElement : null;
    const key = active && ['inboxRead', 'inboxDelete', 'inboxOpen', 'inboxFilter', 'inboxMore', 'inboxClose', 'inboxReadAll', 'inboxRetry'].find((name) => name in active.dataset);
    const same = key ? [key, active.dataset[key]] : active?.id ? ['id', active.id] : null;
    const scrolled = [...box.querySelectorAll('.inbox-body, #inbox-filters')].map((node) => [node.scrollTop, node.scrollLeft]);
    box.innerHTML = html;
    box.drawn = html;
    [...box.querySelectorAll('.inbox-body, #inbox-filters')].forEach((node, index) => { [node.scrollTop, node.scrollLeft] = scrolled[index] ?? [0, 0]; });
    if (!same) return;
    const [name, value] = same;
    const next = name === 'id' ? $(value) : [...box.querySelectorAll(`[data-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}]`)].find((node) => node.dataset[name] === value);
    (next ?? $(box === panel()?.firstElementChild ? 'inbox-title' : 'view-title'))?.focus({ preventScroll: true });
}

export const bellButton = () => `<button class="campus-bell" type="button" data-inbox-toggle aria-haspopup="dialog" aria-expanded="false" aria-controls="campus-inbox" aria-label="${bellName()}">${tools.icon('bell')}<span class="inbox-count" data-inbox-count aria-hidden="true"${account.unread ? '' : ' hidden'}>${account.unread > 9 ? '9+' : account.unread}</span></button>`;
const bellName = () => (account.unread ? tr(`Notificaciones, ${account.unread} sin leer`, `Notifications, ${account.unread} unread`) : tr('Notificaciones', 'Notifications'));
function paintCount() {
    for (const node of document.querySelectorAll('[data-inbox-count]')) { node.hidden = !account.unread; node.textContent = account.unread > 9 ? '9+' : account.unread; }
    for (const bell of document.querySelectorAll('[data-inbox-toggle]')) bell.setAttribute('aria-label', bellName());
    for (const note of document.querySelectorAll('[data-inbox-note]')) note.textContent = account.unread ? tr(`, ${account.unread} sin leer`, `, ${account.unread} unread`) : '';
}
function paint() {
    paintCount();
    if (panel().open) swap(panel().firstElementChild, panelHtml());
    if (inSection()) { const waiting = target && !items.get(target)?.read; swap($('inbox-section'), sectionHtml()); if (waiting && items.get(target)) showTarget(); }
    tools.inboxChanged?.();
}
function say(text) {
    const box = (panel().open ? panel() : document).querySelector('[data-inbox-live]');
    if (box) box.textContent = text;
}

// ── La ventana ─────────────────────────────────────────────────────────────────────────────
// En computadora va debajo de la campana y la página sigue disponible; en el celular es una hoja y lo de atrás espera.
const sheet = matchMedia('(max-width: 640px)');
function position() {
    if (!opener?.isConnected || !panel().open) return;
    const bell = opener.getBoundingClientRect();
    const bar = opener.closest('.campus-top, .aula-bar')?.getBoundingClientRect();
    const width = panel().offsetWidth;
    const left = Math.min(Math.max(16, bell.right + 48 - width), innerWidth - width - 16);
    document.documentElement.style.setProperty('--inbox-top', `${Math.round(Math.max(bar?.bottom ?? bell.bottom, 0) + 8)}px`);
    document.documentElement.style.setProperty('--inbox-right', `${Math.round(document.documentElement.clientWidth - left - width)}px`);
}
function openPanel(bell) {
    opener = bell;
    if (sheet.matches) panel().showModal(); else panel().show();
    bell.setAttribute('aria-expanded', 'true');
    paint();
    position();
    $('inbox-title').focus();
    if (Date.now() - checkedAt > 5000 || pages.all.phase === 'failed') checkInbox();
}
function closePanel({ focus = true } = {}) {
    if (!panel().open) return;
    panel().close();
    if (focus && opener?.isConnected) opener.focus();
}

export function setupInbox(shared) {
    if (!getSession() || (backend && !account.user)) return;
    tools = shared;
    setupPopups();
    // Recién publicado el sitio, el navegador puede traer la página anterior del campus, que no tiene esta ventana.
    if (!panel()) document.body.insertAdjacentHTML('beforeend', '<dialog class="campus-inbox fx-drop" id="campus-inbox" aria-labelledby="inbox-title"><div class="inbox-panel"></div><p class="sr-only" role="status" data-inbox-live></p></dialog>');
    panel().addEventListener('close', () => { for (const bell of document.querySelectorAll('[data-inbox-toggle]')) bell.setAttribute('aria-expanded', 'false'); });
    addEventListener('resize', () => { if (panel().open && sheet.matches !== panel().matches(':modal')) closePanel({ focus: false }); position(); });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !panel().open || event.defaultPrevented || document.querySelector('dialog:modal:not(#campus-inbox)')) return;
        event.preventDefault();
        closePanel();
    });
    document.addEventListener('pointerdown', ({ target: node }) => { if (panel().open && !node.closest('#campus-inbox, [data-inbox-toggle], .campus-toasts')) closePanel({ focus: false }); });
    document.addEventListener('click', (event) => {
        const { target: node } = event;
        if (node === panel()) { closePanel(); return; } // el fondo de la hoja
        const button = node.closest('[data-inbox-toggle], [data-inbox-open], [data-inbox-read], [data-inbox-delete], [data-inbox-undo], [data-inbox-filter], [data-inbox-more], [data-inbox-read-all], [data-inbox-retry], [data-inbox-close]');
        if (node.closest('#campus-inbox a')) closePanel({ focus: false });
        if (!button) return;
        const { inboxOpen, inboxRead, inboxDelete, inboxUndo, inboxFilter } = button.dataset;
        if ('inboxToggle' in button.dataset) { if (panel().open) closePanel(); else openPanel(button); }
        else if (inboxOpen) {
            setRead(inboxOpen, true);
            if (button.getAttribute('href') === location.hash) { target = inboxOpen; showTarget(); }
        }
        else if (inboxRead) setRead(inboxRead, !items.get(inboxRead)?.read);
        else if (inboxDelete) remove(inboxDelete);
        else if (inboxUndo) undo(inboxUndo);
        else if (inboxFilter) choose(inboxFilter);
        else if ('inboxMore' in button.dataset) loadPage(filter, { more: true });
        else if ('inboxReadAll' in button.dataset) readAll();
        else if ('inboxRetry' in button.dataset) loadPage(panel().contains(button) ? 'all' : filter);
        else closePanel();
    });
    addEventListener('hashchange', () => {
        closePanel({ focus: false });
        if (!location.hash.startsWith('#notifications')) forget();
    });
    addEventListener('solara:notifications', () => { paintCount(); if (account.unread !== counts.unread) checkInbox(); });
    // Se borró o se leyó en otra pestaña: backend.js ya vuelve a pedir la cuenta; aquí, la lista.
    addEventListener('storage', ({ key }) => { if (key === 'solara-account-changed') { if (document.hidden) checkedAt = 0; else setTimeout(checkInbox, 400); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !isExpired() && Date.now() - checkedAt > 15_000) checkInbox(); });
    setInterval(() => { if (!document.hidden && !isExpired() && Date.now() - checkedAt > EVERY - 1000) checkInbox(); }, EVERY);
    if (!backend) { setupDemoInbox(() => tools.items()); onDemoInbox(checkInbox); }
    onLanguage(paint);
    // En la demostración la pide el campus al dibujarse, después de avisar de los créditos recién ganados.
    if (backend) checkInbox();
}
function choose(name) {
    filter = name;
    // «Sin leer» conserva a la vista lo que se va marcando; al volver a elegirlo, se pide de nuevo.
    if (name === 'unread') pages.unread = emptyPage();
    for (const [id, item] of items) if (item.deleted) drop(id);
    paint();
    if (pages[name].phase !== 'ready') loadPage(name);
}
function drop(id) {
    items.delete(id);
    for (const page of Object.values(pages)) page.ids = page.ids.filter((other) => other !== id);
}
// Al salir de la sección se olvidan los filtros y los «Deshacer» que quedaron.
function forget() {
    target = '';
    filter = 'all';
    for (const [id, item] of items) if (item.deleted) drop(id);
    for (const name of ['unread', 'team', 'courses', 'account']) pages[name] = emptyPage();
}
