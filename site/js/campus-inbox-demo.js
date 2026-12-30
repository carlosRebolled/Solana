// Bandeja de la versión de demostración (GitHub Pages, sin servidor). No inventa nada: sale de lo que se hizo en este
// navegador (pagos de demostración, cursos terminados, créditos ganados), de lo que se envió desde el panel de demostración
// y del chat. Solo se guarda qué se leyó y qué se borró, en este navegador.
import { findCourse, englishCourses, saleState, demoAccount } from './data.js';
import { launchText } from './course-sale.js';
import { readOrders } from './entitlements.js';
import { readLog, dayKey } from './campus-activity.js';
import { creditState, rules } from './rewards.js';
import { demoFolio } from './certificates.js';
import { ADVISORS, CHAT_HOST } from './chat-host.js';
import { readDemoChat, DEMO_CHAT_KEY } from './demo-chat.js';
import { demoWorkNotices, DEMO_WORK_KEY } from './demo-coursework.js';
import { demoCallNotices, DEMO_CALLS_KEY } from './demo-calls.js';
import { demoStudent, examsLeft } from './coursework.js';

const KEY = 'solara-demo-notifications';
const PANEL_DATA = 'solara-demo-admin-data';
const SIZE = 20;
const TEAM = ['notice', 'news', 'answer', 'reply', 'chat', 'call_confirmed', 'call_changed', 'call_proposed', 'call_cancelled', 'call_today'];
const COURSES = ['course_open', 'certificate', 'assignment', 'assignment_due', 'assignment_graded', 'assignment_returned'];

// `at`: cuándo se vio por primera vez cada hecho que no trae su hora.
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const saved = () => ({ at: {}, read: [], hidden: [], ...read(KEY, {}) });
function change(edit) {
    const state = saved();
    edit(state);
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* sin almacenamiento: dura lo que la página */ }
}
let library = () => [];
export const setupDemoInbox = (items) => { library = items; };

const titles = (id) => { const course = findCourse(id); return course ? { es: course.title, en: englishCourses[id]?.[0] ?? course.title } : { es: id, en: id }; };
const list = (names, language) => new Intl.ListFormat(language, { type: 'conjunction' }).format(names);

function facts() {
    const rows = [{ id: 'bienvenida', kind: 'welcome', link: '#catalog', titleEs: 'Bienvenida al campus virtual', titleEn: 'Welcome to the virtual campus', bodyEs: 'Tus cursos, tu progreso, tus pagos y tu certificado están en este mismo lugar.', bodyEn: 'Your courses, progress, payments and certificate are all in this one place.' }];
    const owned = library();
    // Pagos de demostración hechos en este navegador.
    const orders = readOrders();
    if (orders.length) {
        for (const date of [...new Set(orders.map((row) => row.date))]) {
            const bought = orders.filter((row) => row.date === date);
            const [ready, waiting] = [bought.filter((row) => saleState(findCourse(row.course) ?? {}) !== 'presale'), bought.filter((row) => saleState(findCourse(row.course) ?? {}) === 'presale')];
            const say = (language, access, reserved, note) => [
                ready.length ? access(list(ready.map((row) => (language === 'es' ? `«${titles(row.course).es}»` : `“${titles(row.course).en}”`)), language)) : '',
                ...waiting.map((row) => reserved(titles(row.course)[language], launchText(findCourse(row.course).launchDate, language))), note
            ].filter(Boolean).join(' ');
            rows.push({
                id: `compra:${bought.map((row) => row.order).join('+')}`, kind: 'purchase', link: ready.length === 1 && !waiting.length ? `#course/${ready[0].course}/1` : '#courses', date: date === dayKey() ? null : `${date}T18:00:00.000Z`,
                titleEs: 'Compra confirmada', titleEn: 'Purchase confirmed',
                bodyEs: say('es', (names) => `Ya tienes acceso a ${names}.`, (name, day) => `Reservaste «${name}». Sus clases se abren el ${day}.`, 'Es un pago de demostración: no se cobró nada.'),
                bodyEn: say('en', (names) => `You now have access to ${names}.`, (name, day) => `You reserved “${name}”. Its lessons open on ${day}.`, 'This is a demo payment: nothing was charged.')
            });
        }
    }
    for (const { id } of owned.filter((item) => item.status === 'done' && !examsLeft(item.id).length)) {
        const at = readLog().find((event) => event.type === 'lesson' && event.course === id)?.at;
        rows.push({
            id: `certificado:${id}`, kind: 'certificate', link: '#certificates', course: id, date: at ? new Date(at).toISOString() : null, titleEs: `Terminaste «${titles(id).es}»`, titleEn: `You finished “${titles(id).en}”`,
            bodyEs: `Tu certificado ${demoFolio(id)} ya está listo para descargar.`, bodyEn: `Your certificate ${demoFolio(id)} is ready to download.`
        });
    }
    // Los créditos ganados, un aviso por día.
    const earned = rules.enabled ? (creditState().history ?? []).filter((row) => row.amount > 0 && row.reason !== 'return') : [];
    for (const day of new Set(earned.map((row) => dayKey(new Date(row.date))))) {
        const those = earned.filter((row) => dayKey(new Date(row.date)) === day);
        const total = those.reduce((sum, row) => sum + row.amount, 0);
        rows.push({
            id: `creditos:${day}`, kind: 'credits', link: '#credits', date: those[0].date, titleEs: `Ganaste ${total} ${total === 1 ? 'crédito' : 'créditos'}`, titleEn: `You earned ${total} ${total === 1 ? 'credit' : 'credits'}`,
            bodyEs: 'Por lo que hiciste ese día en el campus. En la demostración no tienen valor real.', bodyEn: 'For what you did in the campus that day. In the demo they have no real value.'
        });
    }
    // Lo que se envió desde el panel de demostración de este navegador (el envío de ejemplo que trae el panel, no).
    // Los programados que ya cumplieron su hora también, aunque nadie haya vuelto a abrir el panel.
    const panel = read(PANEL_DATA, {});
    const due = (panel?.scheduled_notices ?? []).filter((row) => !row.sent_at && !row.canceled_at && row.send_at <= new Date().toISOString()).map((row) => ({ ...row, created_at: row.send_at }));
    // Un aviso para una parte del curso llega aquí solo si esta persona va así; sin fechas en la demostración, quien lo empezó cuenta como que avanza.
    const going = (item) => (item.completed === 0 ? 'not_started' : item.completed >= item.total ? 'finished' : 'active');
    for (const row of [...(panel?.notifications ?? []), ...due]) {
        if (row.id === 'demo-n1' || row.withdrawn_at || !(row.audience === 'all' || (row.audience === 'user' && row.user_id === demoAccount.id) || (row.audience === 'course' && owned.some((item) => item.id === row.course_id && (!row.segment || row.segment === going(item)))))) continue;
        rows.push({ id: row.id, kind: row.kind, link: row.link, course: row.course_id, date: row.created_at, titleEs: row.title_es, titleEn: row.title_en, bodyEs: row.body_es, bodyEn: row.body_en, eventOn: row.event_on, eventTime: row.event_time });
    }
    const chat = readDemoChat();
    const answer = chat.messages.filter((message) => message.fromTeam).at(-1);
    if (answer) rows.push({ id: `chat:${answer.id}`, kind: 'chat', link: '#chat', date: answer.at, known: chat.studentReadId >= answer.id, titleEs: `${(ADVISORS[answer.advisor] ?? CHAT_HOST).name} te respondió en el chat`, titleEn: `${(ADVISORS[answer.advisor] ?? CHAT_HOST).name} replied in the chat`, bodyEs: answer.body.slice(0, 160), bodyEn: answer.body.slice(0, 160) });
    rows.push(...demoWorkNotices(demoStudent(), titles), ...demoCallNotices());
    return rows;
}

function rows() {
    const all = facts();
    let state = saved();
    const undated = all.filter((row) => !row.date && !state.at[row.id]);
    if (undated.length) { change((next) => { for (const row of undated) next.at[row.id] = new Date().toISOString(); }); state = saved(); }
    return all.filter((row) => !state.hidden.includes(row.id)).map(({ known, ...row }) => ({
        course: null, eventOn: null, eventTime: null, ...row, date: row.date ?? state.at[row.id] ?? new Date().toISOString(), read: Boolean(known) || state.read.includes(row.id),
        group: TEAM.includes(row.kind) ? 'team' : COURSES.includes(row.kind) ? 'courses' : 'account'
    })).sort((a, b) => (a.date === b.date ? (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1));
}
const totals = (all) => ({ total: all.length, unread: all.filter((row) => !row.read).length, ...Object.fromEntries(['team', 'courses', 'account'].map((group) => [group, all.filter((row) => row.group === group).length])) });
const answer = () => ({ ok: true, unread: totals(rows()).unread });
const without = (names, id) => names.filter((name) => name !== id);

/** Las mismas funciones que la bandeja con servidor, sobre este navegador. */
export const demoInbox = {
    async list({ filter = 'all', before = '' } = {}) {
        const all = rows();
        const shown = all.filter((row) => filter === 'all' || (filter === 'unread' ? !row.read : row.group === filter));
        const from = before ? shown.findIndex((row) => row.id === before) + 1 : 0;
        const page = shown.slice(from, from + SIZE);
        const counts = totals(all);
        return { notifications: page, counts, unread: counts.unread, next: shown.length > from + SIZE ? page.at(-1).id : null };
    },
    async setRead(id, value) { change((state) => { state.read = value ? [...new Set([...state.read, id])] : without(state.read, id); }); return answer(); },
    async hide(id) { change((state) => { state.hidden = [...new Set([...state.hidden, id])]; }); return answer(); },
    async restore(id, value) { change((state) => { state.hidden = without(state.hidden, id); state.read = value ? [...new Set([...state.read, id])] : without(state.read, id); }); return answer(); },
    async readAll() { const ids = rows().map((row) => row.id); change((state) => { state.read = [...new Set([...state.read, ...ids])]; }); return answer(); }
};
// Cambió algo en otra pestaña: el panel envió una, el chat respondió, se terminó una clase o se leyó una.
export function onDemoInbox(run) {
    addEventListener('storage', ({ key }) => { if (key === null || [KEY, PANEL_DATA, DEMO_CHAT_KEY, DEMO_WORK_KEY, DEMO_CALLS_KEY, 'solara-demo-orders', 'solara-demo-progress', 'solara-demo-credits'].includes(key)) run(); });
}
