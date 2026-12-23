// Mensajes «Escríbenos», ajustes del sitio, registro de cambios, exportaciones CSV y la creación del
// primer administrador.
import { json, readJson, notFound, forbidden } from '../../lib/http.js';
import { sha256 } from '../../lib/crypto.js';
import { audit } from '../../lib/audit.js';
import { paypalStatus } from '../../lib/paypal.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Feedback } from '../../models/Feedback.js';
import { Setting, SETTING_DEFAULTS } from '../../models/Setting.js';
import { AuditLog } from '../../models/AuditLog.js';
import { EXPORTS } from '../../models/Report.js';
import { saveSetting, exportRows, toCsv } from '../../services/AdminService.js';
import { createFirstAdmin } from '../../services/UserService.js';
import { environmentOf } from '../../config/environment.js';
import { schoolToday } from '../../lib/courseSale.js';
import { pageRequest, auditFilterRequest, feedbackFilterRequest, feedbackUpdateRequest, settingRequests } from '../../requests/site.js';
import { setupRequest } from '../../requests/people.js';

// ---------- Mensajes ----------

export async function feedback(request, env) {
    await authorize(env, request, 'feedback');
    const url = new URL(request.url);
    const page = pageRequest(url);
    const { rows, total } = await Feedback.page(env.DB, { ...feedbackFilterRequest(url), ...page });
    return json({ feedback: rows, total, page: page.page, pageSize: page.pageSize });
}

export async function updateFeedback(request, env, { id }) {
    const user = await authorize(env, request, 'feedback');
    const data = feedbackUpdateRequest(await readJson(request));
    if (!(await Feedback.update(env.DB, id, data))) throw notFound('Mensaje no encontrado.');
    await audit(env, request, user, 'feedback.update', id, { status: data.status });
    return json({ ok: true });
}

export async function destroyFeedback(request, env, { id }) {
    const user = await authorize(env, request, 'feedback');
    if (!(await Feedback.delete(env.DB, id))) throw notFound('Mensaje no encontrado.');
    await audit(env, request, user, 'feedback.delete', id);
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
    const value = validate((await readJson(request, 512 * 1024)).value);
    await saveSetting(env, user, key, value);
    await audit(env, request, user, 'settings.update', key, key === 'texts' ? { texts: Object.keys(value).length } : value);
    return json({ ok: true, value });
}

// ---------- Registro y exportaciones ----------

export async function auditLog(request, env) {
    await authorize(env, request, 'audit');
    const url = new URL(request.url);
    const page = pageRequest(url);
    return json({ entries: await AuditLog.page(env.DB, { ...page, ...auditFilterRequest(url) }), page: page.page, pageSize: page.pageSize });
}

export async function exportCsv(request, env, { kind }) {
    const spec = EXPORTS[kind];
    if (!spec) throw notFound('Exportación no encontrada.');
    const user = await authorize(env, request, spec.ability);
    const rows = await exportRows(env, kind);
    await audit(env, request, user, 'export', kind, { rows: rows.length });
    return new Response(toCsv(rows, spec.columns), {
        headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="solara-${spec.file}-${schoolToday()}.csv"`,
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
