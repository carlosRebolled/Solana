// Mensajes «Escríbenos», ajustes del sitio, registro de cambios, exportaciones CSV y la creación del
// primer administrador.
import { conflict, json, readJson, isConfirmed, needsConfirmation, notFound, forbidden } from '../../lib/http.js';
import { sha256 } from '../../lib/crypto.js';
import { audit } from '../../lib/audit.js';
import { ensureUnchanged } from '../../lib/validate.js';
import { feedbackChange } from '../../../../site/js/changed-meanwhile.js';
import { toCsv } from '../../../../site/js/csv.js';
import { paypalStatus } from '../../lib/paypal.js';
import { abilities, authorize } from '../../policies/StaffPolicy.js';
import { Feedback, PRIVACY_TOPIC } from '../../models/Feedback.js';
import { Setting, SETTING_DEFAULTS } from '../../models/Setting.js';
import { AuditLog } from '../../models/AuditLog.js';
import { EXPORTS } from '../../models/Report.js';
import { saveSetting, exportRows } from '../../services/AdminService.js';
import { createFirstAdmin } from '../../services/UserService.js';
import { environmentOf } from '../../config/environment.js';
import { schoolToday } from '../../lib/courseSale.js';
import { pageRequest, feedbackUpdateRequest, settingRequests } from '../../requests/site.js';
import { setupRequest } from '../../requests/people.js';
import { handoffRequest } from '../../requests/team.js';
import { deskOf, desksOf, handOff, setsAside } from '../../services/TeamService.js';
import { auditListRequest, feedbackListRequest, leadListRequest, orderListRequest, scholarshipListRequest, studentListRequest, subscriberListRequest, syllabusListRequest, usedFilters, userListRequest } from '../../requests/lists.js';
import { queueRequest } from '../../requests/coursework.js';

// ---------- Mensajes ----------

export async function feedback(request, env) {
    const user = await authorize(env, request, 'feedback');
    const url = new URL(request.url);
    const page = pageRequest(url);
    const { rows, total, counts } = await Feedback.page(env.DB, { ...feedbackListRequest(url), aside: setsAside(user), ...page });
    const desks = await desksOf(env, user, 'feedback', rows.map((row) => row.id));
    // El identificador de la cuenta solo sirve para abrir su ficha: va con el permiso de personas. El del chat, con el del chat.
    const shown = rows.map(({ user_id, chat_id, team_notes, ...row }) => ({ ...row, desk: desks[row.id], ...(abilities.users(user) ? { user_id } : {}), ...(abilities.chat(user) ? { chat_id } : {}) }));
    return json({ feedback: shown, total, counts, page: page.page, pageSize: page.pageSize });
}

export async function updateFeedback(request, env, { id }) {
    const user = await authorize(env, request, 'feedback');
    const body = await readJson(request);
    const data = feedbackUpdateRequest(body);
    const item = await Feedback.find(env.DB, id);
    if (!item) throw notFound('Mensaje no encontrado.');
    const { clash, status, admin_note } = feedbackChange(item, data, body.before);
    if (clash) throw conflict(clash, { current: { admin_note: item.admin_note } });
    await Feedback.update(env.DB, id, { status, admin_note }, user.id);
    await audit(env, request, user, 'feedback.update', id, { status, ...(admin_note === (item.admin_note || null) ? {} : { note: admin_note ? 'cambiada' : 'borrada' }) });
    return json({ ok: true, item: { status, admin_note } });
}

// «Pasar a la administración» con su motivo, retomarlo, o devolverlo con una respuesta (ver TeamService.handOff).
export async function escalateFeedback(request, env, { id }) {
    const user = await authorize(env, request, 'feedback');
    const data = handoffRequest(await readJson(request));
    if (!(await Feedback.find(env.DB, id))) throw notFound('Mensaje no encontrado.');
    const { at, action, detail } = await handOff(env, user, 'feedback', id, data);
    if (action) await audit(env, request, user, `feedback.${action}`, id, detail);
    return json({ ok: true, escalated_at: at, desk: await deskOf(env, user, 'feedback', id) });
}

export async function destroyFeedback(request, env, { id }) {
    const user = await authorize(env, request, 'feedback');
    const item = await Feedback.find(env.DB, id);
    if (!item) throw notFound('Mensaje no encontrado.');
    if (item.topic === PRIVACY_TOPIC && item.status !== 'resolved' && !isConfirmed(request)) {
        throw needsConfirmation('Es una solicitud sobre datos personales y todavía no está resuelta. Hay que responderla en cinco días hábiles. ¿Borrarla de todas formas?');
    }
    await Feedback.delete(env.DB, id);
    // Qué se borró, sin el texto ni los datos de quien escribió.
    await audit(env, request, user, 'feedback.delete', id, { kind: item.kind, topic: item.topic, status: item.status, received: item.created_at.slice(0, 10) });
    return json({ ok: true });
}

// ---------- Ajustes ----------

export async function settings(request, env) {
    await authorize(env, request, 'settings');
    return json({
        settings: await Setting.all(env.DB),
        defaults: SETTING_DEFAULTS,
        paypal: paypalStatus(env),
        demoPayments: environmentOf(env).demoPayments,
        environment: environmentOf(env).name
    });
}

export async function putSetting(request, env, { key }) {
    const user = await authorize(env, request, 'settings');
    const validate = settingRequests[key];
    if (!validate) throw notFound('Ajuste no encontrado.');
    const body = await readJson(request, 512 * 1024);
    const value = validate(body.value);
    ensureUnchanged(body.before, (await Setting.all(env.DB))[key], value);
    await saveSetting(env, user, key, value);
    await audit(env, request, user, 'settings.update', key, settingDetail(key, value));
    return json({ ok: true, value });
}

// En el registro queda qué se cambió; de los textos y los testimonios, solo cuántos hay (pueden traer el nombre de una persona).
function settingDetail(key, value) {
    if (key === 'texts') return { texts: Object.keys(value).length };
    if (key === 'faq') return value ? { questions: value.length } : { original: true };
    if (key === 'testimonials') return value ? { testimonials: value.length, examples: value.filter((item) => item.example).length } : { original: true };
    return value;
}

// ---------- Registro y exportaciones ----------

export async function auditLog(request, env) {
    await authorize(env, request, 'audit');
    const url = new URL(request.url);
    const page = pageRequest(url);
    const filters = auditListRequest(url);
    const [entries, total, people] = await Promise.all([AuditLog.page(env.DB, { ...page, ...filters }), AuditLog.count(env.DB, filters), AuditLog.people(env.DB)]);
    return json({ entries, total, people, page: page.page, pageSize: page.pageSize });
}

// Con ?format=rows devuelve las columnas con su tipo y las filas, para que el panel arme el Excel: mismo permiso, mismos filtros y
// también queda en el registro. Cada descarga lee los mismos filtros que su lista. Con ?lang=en, los encabezados, los valores y el nombre del archivo van en inglés.
const exportFilters = { users: userListRequest, enrollments: userListRequest, orders: orderListRequest, leads: leadListRequest, subscribers: subscriberListRequest, syllabus: syllabusListRequest, prospects: () => ({}), surveys: () => ({}), sources: () => ({}), feedback: feedbackListRequest, students: studentListRequest, scholarships: scholarshipListRequest, submissions: queueRequest };

export async function exportCsv(request, env, { kind }) {
    const spec = EXPORTS[kind];
    if (!spec) throw notFound('Exportación no encontrada.');
    const user = await authorize(env, request, spec.ability);
    const url = new URL(request.url);
    const language = url.searchParams.get('lang') === 'en' ? 'en' : 'es';
    const filters = exportFilters[kind](url);
    if (kind === 'students' && !filters.course) throw notFound('Curso no encontrado.');
    // Entregas: como en su lista, solo encuentra por correo quien puede ver correos.
    const rows = await exportRows(env, kind, kind === 'submissions' ? { ...filters, email: abilities.users(user) } : filters, language);
    const excel = url.searchParams.get('format') === 'rows';
    await audit(env, request, user, 'export', kind, { rows: rows.length, ...usedFilters(filters), ...(excel ? { format: 'xlsx' } : {}) });
    const { columns, file } = spec[language];
    if (excel) return json({ file, columns: columns.map((title, index) => ({ title, type: spec.types[index] })), rows: rows.map((row) => columns.map((column) => row[column])) });
    return new Response(toCsv(rows, columns), {
        headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="solara-${file}-${schoolToday()}.csv"`,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff'
        }
    });
}

// ---------- Primer administrador ----------

// Con el secreto SETUP_TOKEN (24 caracteres o más). Los hashes se comparan para no filtrar el
// secreto por el tiempo de respuesta.
export async function setup(request, env) {
    if (!env.SETUP_TOKEN || env.SETUP_TOKEN.length < 24) throw forbidden('Configura el secreto SETUP_TOKEN (24 caracteres o más) para crear el primer administrador.');
    const body = await readJson(request);
    if ((await sha256(String(body.token ?? ''))) !== (await sha256(env.SETUP_TOKEN))) throw forbidden('Código de instalación incorrecto.');
    const data = setupRequest(body);
    const id = await createFirstAdmin(env, data);
    await audit(env, request, { id }, 'setup.admin', id, { email: data.email });
    return json({ ok: true }, { status: 201 });
}
