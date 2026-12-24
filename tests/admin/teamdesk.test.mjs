// Notificaciones, mensajes, inicio de cada rol y páginas sin permiso: funciones puras, sin navegador.
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audienceText, canRepeat, eventText, linkKey, noticeForm, noticePage, noticePreview, noticesPage, originOf, originsFor } from '../../site/admin/views/notifications.js';
import { belongs, chatReplyForm, messageQuery, messagesPage } from '../../site/admin/views/messages.js';
import { dashboardPage, guide, warnings, workText } from '../../site/admin/views/dashboard.js';
import { accountBadge, demoLogin, loginForm, noAccess } from '../../site/admin/views/layout.js';
import { coverCounts, missingOf } from '../../site/admin/core/course-missing.js';
import { CREATE } from '../../site/admin/core/actions.js';

const evil = '<img src=x onerror=alert(1)>';
const notice = (extra = {}) => ({ id: 'n1', kind: 'notice', audience: 'course', course_id: 'aves', course_title: 'Aves', title_es: 'Sesión en vivo', title_en: 'Live session', body_es: 'Hola', body_en: 'Hi', link: null, event_on: null, event_time: null, created_at: '2026-12-01T15:00:00.000Z', withdrawn_at: null, author: 'Ana', people: 23, reads: 4, mine: false, ...extra });
const listOf = (rows) => ({ notifications: rows, total: rows.length, page: 1, pageSize: 50 });
const message = (extra = {}) => ({ id: 'f1', kind: 'pregunta', message: 'Hola', name: 'Laura', email: 'l@x.cr', status: 'new', created_at: '2026-12-01T15:00:00.000Z', reach: 'chat', ...extra });
const inbox = (rows, extra = {}) => messagesPage({ data: { feedback: rows, total: rows.length, page: 1, pageSize: 50, counts: { open: 2, new: 1, read: 1, privacy: 0, escalated: 0, resolved: 3, total: 5 } }, filters: { estado: '', q: '', tipo: '', respuesta: '' }, exportUrl: '/x', canChat: true, ...extra });

test('notificaciones: todo texto se escapa, también en la ventana y en la vista previa', () => {
    const row = notice({ title_es: evil, title_en: evil, body_es: evil, body_en: evil, course_title: evil, author: evil });
    const filters = { ver: '', q: evil, para: '', estado: '' };
    const html = [noticesPage({ data: listOf([row]), filters, isAdmin: true }), noticePage({ notification: row, recipients: [{ id: 'u', name: evil, email: evil, read_at: null }] }, { isAdmin: true }),
        noticePreview(row, 'en'), noticeForm({ data: { ...row, email: evil }, courses: [{ id: 'c', title_es: evil }] })].join('');
    assert.equal(html.includes('<img src=x'), false);
});

test('notificaciones: «Automáticas» es solo de la administración y cada quien retira lo que puede', () => {
    assert.deepEqual(originsFor(false).map(([slug]) => slug), ['', 'mias', 'equipo']);
    assert.equal(originOf('automaticas', false), 'all');
    assert.equal(originOf('automaticas', true), 'automatic');
    const filters = { ver: '', q: '', para: '', estado: '' };
    const page = (row, isAdmin) => noticesPage({ data: listOf([row]), filters, isAdmin });
    assert.doesNotMatch(page(notice(), false), /data-withdraw/);
    assert.match(page(notice({ mine: true }), false), /data-withdraw/);
    assert.match(page(notice(), true), /data-withdraw/);
    assert.doesNotMatch(page(notice({ withdrawn_at: '2026-12-02T00:00:00Z' }), true), /data-withdraw/);
    assert.match(page(notice(), true), /4 de 23/);
    assert.match(page(notice(), true), /No se envían por correo/);
    assert.equal(canRepeat(notice({ kind: 'purchase' })), false);
});

test('notificaciones: sin nada, la lista dice por qué; con filtros, cómo quitarlos', () => {
    const page = (filters) => noticesPage({ data: listOf([]), filters: { ver: '', q: '', para: '', estado: '', ...filters }, isAdmin: true });
    assert.match(page({}), /Todavía no se ha enviado ninguna[\s\S]*data-new/);
    assert.match(page({ ver: 'mias' }), /Todavía no has enviado ninguna/);
    assert.match(page({ q: 'x' }), /Nada coincide[\s\S]*Quitar filtros/);
});

test('notificaciones: destino, enlace, fecha y vista previa en los dos idiomas', () => {
    assert.equal(audienceText(notice()), 'Estudiantes de «Aves»');
    assert.equal(audienceText(notice({ audience: 'user', person: null, person_email: 'a@b.c' })), 'a@b.c');
    assert.equal(linkKey('./campus.html#catalogo/aves'), 'course');
    assert.equal(linkKey('./campus.html#catalogo'), 'catalog');
    assert.equal(linkKey(null), 'none');
    assert.match(eventText({ event_on: '2027-01-28', event_time: '18:30' }), /28 de enero de 2027, 6:30.*hora de Costa Rica/);
    assert.match(eventText({ event_on: '2027-01-28' }, 'en'), /January 28, 2027$/);
    // Sin inglés escrito, quien usa el campus en inglés la lee en español.
    assert.match(noticePreview({ title_es: 'Hola', body_es: 'Texto', title_en: '', body_en: '' }, 'en'), /Hola[\s\S]*Texto[\s\S]*Solara team/);
    assert.match(noticePreview({ title_es: '', body_es: '' }), /Aquí sale el título/);
});

test('notificaciones: el detalle enseña quién la recibió solo a quien puede ver las cuentas', () => {
    const recipients = [{ id: 'u1', name: 'Bea', email: 'b@x.cr', read_at: null }];
    assert.match(noticePage({ notification: notice(), recipients }, { isAdmin: true }), /Quién la recibió[\s\S]*#\/personas\/u1[\s\S]*Sin leer/);
    const partner = noticePage({ notification: notice() });
    assert.doesNotMatch(partner, /Quién la recibió/);
    assert.match(partner, /los ve la administración/);
});

test('mensajes: la dirección se traduce a los filtros del servidor y cada mensaje sabe si sigue en la lista', () => {
    assert.deepEqual(messageQuery({ estado: '', q: 'a', tipo: 'queja', respuesta: 'no' }), { status: 'open', q: 'a', kind: 'queja', answered: 'no' });
    assert.deepEqual(messageQuery({ estado: 'administracion', q: '', tipo: '', respuesta: '' }), { escalated: '1', q: '', kind: '', answered: '' });
    assert.equal(messageQuery({ estado: 'inventado' }).status, 'open');
    assert.equal(belongs(message(), { estado: '' }), true);
    assert.equal(belongs(message({ status: 'resolved' }), { estado: '' }), false);
    assert.equal(belongs(message({ status: 'resolved', topic: 'datos personales' }), { estado: 'datos' }), true, 'uno sobre datos personales sigue a la vista al resolverlo');
    assert.equal(belongs(message({ answered_at: 'x' }), { estado: '', respuesta: 'no' }), false);
});

test('mensajes: responder en el chat si se puede; si no, dice por qué y qué hacer', () => {
    const partner = inbox([message()]);
    assert.match(partner, /data-chat>Responder en el chat/);
    assert.match(partner, /data-escalate="yes">Pasar a la administración/);
    assert.doesNotMatch(partner, /data-reply/);
    const guest = inbox([message({ reach: 'guest' })]);
    assert.doesNotMatch(guest, /data-chat/);
    assert.match(guest, /Escribió sin entrar a su cuenta[\s\S]*Pásalo a la administración/);
    const admin = inbox([message({ reach: 'other', escalated_at: 'x', user_id: 'u1' })], { canMail: true, canUsers: true });
    assert.match(admin, /correo distinto[\s\S]*Respóndele por correo/);
    assert.match(admin, /data-reply>Responder por correo/);
    assert.match(admin, /Quitar de la administración/);
    assert.match(admin, /#\/personas\/u1/);
    assert.match(inbox([message({ answered_at: '2026-12-02T00:00:00Z', chat_id: 'c1' })]), /Respondido en el campus[\s\S]*#\/chat\/c1/);
    assert.match(partner, /Por atender \(2\)/);
    assert.match(inbox([message()], { open: new Set(['f1']) }), /data-id="f1" open>/);
    assert.match(inbox([]), /No hay mensajes por atender/);
    assert.equal([inbox([message({ message: evil, name: evil, page: evil, admin_note: evil, topic: evil, reference: evil })]), chatReplyForm(message({ message: evil, name: evil }))].join('').includes('<img src=x'), false);
});

test('curso por completar: dice qué le falta', () => {
    const full = { id: 'a', title_es: 'Aves', title_en: 'Birds', description_es: 'x', description_en: 'x', lesson_count: 2, video_count: 2, image: 'aves', price: 20, status: 'published' };
    const covers = coverCounts([full, { image: 'otra', status: 'published' }, { image: 'aves', status: 'archived' }]);
    assert.deepEqual(missingOf(full, covers), []);
    // «forest» es la foto con la que empieza un curso nuevo y también la de «Fundamentos»: solo estorba si se repite.
    assert.deepEqual(missingOf({ ...full, image: 'forest' }, coverCounts([{ ...full, image: 'forest' }])), []);
    assert.deepEqual(missingOf({ ...full, lesson_count: 0, video_count: 0, price: null }, covers), ['clases', 'precio']);
    assert.deepEqual(missingOf({ ...full, video_count: 1, lessons_no_english: 1 }, covers), ['video', 'ingles']);
    assert.deepEqual(missingOf({ ...full, status: 'coming_soon', launch_date: '2020-01-01', price: null }, coverCounts([full, full])), ['portada', 'fecha']);
});

const stats = { courses: { published: 2 }, lessons: { total: 4, withVideo: 3 }, newFeedback: 1, completedLessons: 0 };
const partnerPermissions = { catalog: true, blog: true, chat: true, feedback: true, notify: true };
const work = {
    chats: { chats: [{ id: 'c1', name: evil, lastBody: evil, lastAt: '2026-12-01T15:00:00Z' }], total: 1 }, messages: { feedback: [message({ name: evil, message: evil })], counts: { open: 1, oldest: '2026-12-01T15:00:00Z' } },
    courses: [{ id: 'aves', title_es: evil, missing: ['video'] }], posts: [{ id: 'p', title_es: evil, status: 'draft' }], titles: new Map()
};

test('inicio de quien colabora: lo que tiene por hacer, lo último que hizo y qué puede, sin ventas', () => {
    const html = dashboardPage({ name: 'Eva Mora', stats: { ...stats, recent: [{ at: '2026-12-01T15:00:00Z', action: 'course.update', target: 'aves', detail: JSON.stringify({ title: evil }) }] }, pending: [], work, permissions: partnerPermissions, guideOpen: true });
    for (const text of ['Chats sin responder', 'Mensajes por atender', 'Cursos por completar', 'Tus artículos', 'Lo último que hiciste', 'Qué puedes hacer aquí', 'Falta video']) assert.match(html, new RegExp(text));
    assert.doesNotMatch(html, /Ingresos|Últimos pedidos/);
    assert.equal(html.includes('<img src=x'), false);
    const free = dashboardPage({ name: 'Eva', stats: { ...stats, recent: [] }, pending: [], work: { chats: { chats: [], total: 0 }, messages: { feedback: [], counts: { open: 0 } }, courses: [], posts: [], titles: new Map() }, permissions: partnerPermissions });
    assert.match(free, /Nadie espera respuesta en el chat[\s\S]*No hay mensajes por atender[\s\S]*Todos los cursos[\s\S]*Todavía no has escrito artículos/);
});

test('inicio: junto a los mensajes por atender se dice cuántos son nuevos, que es lo que cuenta el menú', () => {
    const page = (counts) => dashboardPage({ name: 'Eva', stats: { ...stats, recent: [] }, pending: [], work: { ...work, messages: { feedback: [message()], counts } }, permissions: partnerPermissions });
    assert.match(page({ open: 3, new: 2 }), /Mensajes por atender<\/strong>[^/]*>3<\/span> <small class="adm-muted">2 nuevos; el resto, leídos sin resolver</);
    assert.match(page({ open: 3, new: 0 }), /ya leídos, sin resolver</);
    assert.doesNotMatch(page({ open: 2, new: 2 }), /sin resolver/);
});

test('inicio: quién pidió una llamada y para cuándo, y si falta publicar el horario', () => {
    const calls = { open: false, counts: { waiting: 2 }, calls: [
        { id: 'c 1', status: 'requested', name: evil, start: '2026-12-28T16:00:00Z', options: [] }, { id: 'c2', status: 'proposed', name: 'Quien debe contestar', options: [] },
        { id: 'c3', status: 'requested', name: 'Luz Mora', start: null, options: ['2026-12-28T16:00:00Z', '2026-12-29T16:00:00Z'] }] };
    const page = (given) => dashboardPage({ name: 'Eva', stats: { ...stats, recent: [] }, pending: warnings(stats, null, given), work: { ...work, calls: given }, permissions: { ...partnerPermissions, calls: true } });
    const html = page(calls);
    // La hora es la de Costa Rica, seis horas menos que UTC.
    assert.match(html, /Llamadas por confirmar<\/strong> <span class="adm-count-soft">2<\/span>[\s\S]*href="#\/llamadas\/c%201"[\s\S]*lun, 28 dic, 10:00[\s\S]*Luz Mora[\s\S]*Propone 2 horas/);
    assert.doesNotMatch(html, /Quien debe contestar/);
    assert.equal(html.includes('<img src=x'), false);
    assert.match(html, /El horario de llamadas no está publicado[\s\S]*#\/llamadas\?ver=horario">Publicar el horario/);
    const quiet = page({ open: true, counts: { waiting: 0 }, calls: [] });
    assert.match(quiet, /No hay llamadas por confirmar/);
    assert.doesNotMatch(quiet, /horario de llamadas no está publicado/);
    // Sin ese permiso, o si no se pudieron leer, no se dice nada de llamadas.
    assert.doesNotMatch(page(null), /lamadas por confirmar|horario de llamadas/);
});

test('«Qué puedes hacer aquí» sale de los permisos y no aparece para quien puede todo', () => {
    assert.match(guide(partnerPermissions), /Responder a los estudiantes en el chat[\s\S]*Lo hace la administración[\s\S]*Poner precios/);
    assert.doesNotMatch(guide({ ...partnerPermissions, chat: false }), /Responder a los estudiantes en el chat/);
    assert.equal(guide({ ...partnerPermissions, pricing: true, users: true, sales: true, leads: true, mail: true, settings: true }), '');
});

test('lo último que se hizo se lee sin códigos internos', () => {
    assert.equal(workText({ action: 'course.update', target: 'aves', detail: '{}' }, new Map([['aves', 'Aves']])), 'Editó el curso «Aves»');
    assert.equal(workText({ action: 'feedback.update', target: 'f-123', detail: '{"status":"read"}' }), 'Actualizó un mensaje');
    assert.equal(workText({ action: 'feedback.escalate', target: 'f-123' }), 'Pasó a la administración un mensaje');
    assert.equal(workText({ action: 'enrollment.grant', target: 'u-9', detail: '{"course":"aves"}' }), 'Dio acceso a una cuenta');
    assert.equal(workText({ action: 'notification.send', target: 'n-1', detail: '{"title":"Hola"}' }), 'Envió la notificación «Hola»');
});

test('inicio de la administración: avisa de los mensajes que le pasaron y ofrece los accesos nuevos', () => {
    const pending = warnings({ ...stats, messages: { escalated: 2 } }, { paypal: { enabled: true, env: 'live' }, demoPayments: true, settings: { contactInfo: { email: 'x' } } });
    assert.deepEqual(pending.slice(0, 1), [{ text: '2 mensajes esperan a la administración.', href: '#/mensajes?estado=administracion', label: 'Ver mensajes' }]);
    assert.doesNotMatch(pending.map((item) => item.text).join(' '), /DEMO_PAYMENTS/);
    assert.deepEqual(CREATE.slice(0, 2).map((item) => item.href), ['#/chat', '#/notificaciones?nuevo=1']);
});

test('«Colaborador» en el acceso y en el menú; una sección sin permiso dice a quién pedirla', () => {
    assert.match(loginForm(), /administrador o colaborador/);
    assert.match(demoLogin(), /chat, notificaciones y mensajes/);
    const badge = accountBadge({ name: evil, role: 'editor' });
    assert.match(badge, /Colaborador/);
    assert.equal(badge.includes('<img src=x'), false);
    assert.match(noAccess('Personas'), /<h1[^>]*>Personas<\/h1>[\s\S]*pídele a una persona administradora[\s\S]*#\/panel/);
});

test('notificaciones automáticas: dicen a quién le llegaron y no «Una persona»', () => {
    const row = notice({ kind: 'course_available', audience: 'leads', author: null, created_by: null });
    assert.equal(audienceText(row), 'Interesados en «Aves»');
    assert.equal(audienceText({ ...row, course_title: null }), 'Interesados en un curso que ya no existe');
    assert.match(noticesPage({ data: listOf([row]), filters: { ver: '', q: '', para: '', estado: '' }, isAdmin: true }), />Automática</);
    assert.match(noticePage({ notification: row, recipients: [] }, { isAdmin: true }), /El sitio, de forma automática/);
});

test('mensajes: «Organizaciones» muestra solo ese tema y dice si no hay ninguno', () => {
    assert.deepEqual(messageQuery({ estado: 'organizaciones', q: '', tipo: '', respuesta: '' }), { topic: 'instituciones', q: '', kind: '', answered: '' });
    assert.equal(belongs(message({ topic: 'instituciones' }), { estado: 'organizaciones' }), true);
    assert.equal(belongs(message({ topic: 'campus' }), { estado: 'organizaciones' }), false);
    const html = inbox([], { filters: { estado: 'organizaciones', q: '', tipo: '', respuesta: '' } });
    assert.match(html, /Ninguna organización ha escrito todavía\./);
});
