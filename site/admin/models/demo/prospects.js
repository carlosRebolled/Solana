// Instituciones interesadas y metas de ingresos en la demostración: las mismas reglas que ProspectController y SalesController del servidor.
import { lazyExamples, load, newId, withExamples } from './store.js';
import { STAGES } from '../../../js/prospect-rules.js';
import { GOALS, monthIncome } from '../../../js/income-goals.js';
import { isMonth, moveMonth, thisMonth } from '../../../js/months.js';

const day = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const row = (id, name, data) => ({ id, name, contact: '', email: '', people: null, stage: 'new', owner_id: null, next_step: '', next_on: null, note: '', feedback_id: null, created_at: ago(12), updated_at: ago(3), ...data });
lazyExamples({
    prospects: (tr) => [
        row('demo-i1', tr('Campamento Ejemplo del Norte', 'Example North Camp'), { contact: 'Ana Ejemplo', email: 'ana@example.org', people: 25, stage: 'proposal', next_step: tr('Llamar para resolver dudas de la propuesta', 'Call to answer questions about the proposal'), next_on: day(3) }),
        row('demo-i2', tr('Escuela Ejemplo', 'Example School'), { contact: 'Luis Ejemplo', email: 'luis@example.org', people: 10, stage: 'contacted', next_step: tr('Enviar el resumen del piloto', 'Send the pilot summary'), next_on: day(-2) })
    ],
    income_goals: () => [{ month: thisMonth(), courses: 30000, paths: 15000, total: 50000 }]
});

export function prospectRoutes({ route, authorize, fail, notFound, conflict, commit, text, email, oneOf, integer, isoDate, checkVersion, orderItems }) {
    const all = () => withExamples('prospects');
    const team = () => load().users.filter((user) => user.role !== 'student' && user.status === 'active').map((user) => ({ id: user.id, name: user.full_name, role: user.role }));
    const messages = () => load().feedback.filter((item) => item.topic === 'instituciones');
    const input = (body) => {
        const next_step = text(body.next_step, 'next_step', { max: 200 });
        const next_on = isoDate(body.next_on, 'next_on')?.slice(0, 10) ?? null;
        if (next_step && !next_on) fail(400, 'Escribe la fecha del próximo paso.', 'next_on');
        if (body.owner_id && !team().some((user) => user.id === body.owner_id)) fail(400, 'Elige a alguien del equipo.', 'owner_id');
        return {
            name: text(body.name, 'name', { min: 2, max: 160, required: true }), contact: text(body.contact, 'contact', { max: 160 }), email: body.email ? email(body.email) : '', people: integer(body.people, 'people', { min: 1, max: 100000, nullable: true }),
            stage: oneOf(body.stage, STAGES.map(([key]) => key), 'stage', 'new'), owner_id: body.owner_id || null, next_step, next_on, note: text(body.note, 'note', { max: 2000 })
        };
    };
    const byDate = (a, b) => ['won', 'lost'].includes(a.stage) - ['won', 'lost'].includes(b.stage) || (a.next_on ?? '9').localeCompare(b.next_on ?? '9');

    route('GET', '/api/admin/prospects', () => {
        authorize('sales');
        const people = team();
        return {
            prospects: all().map((item) => ({ ...item, owner_name: people.find((user) => user.id === item.owner_id)?.name ?? null })).sort(byDate), team: people,
            waiting: messages().filter((item) => item.status !== 'resolved' && !all().some((known) => known.feedback_id === item.id)).map(({ id, name, email: address, message, created_at }) => ({ id, name, email: address, message, created_at }))
        };
    });
    route('POST', '/api/admin/prospects', (params, body) => {
        const user = authorize('sales');
        const data = input(body);
        if (body.feedback_id && !messages().some((item) => item.id === body.feedback_id)) notFound('Mensaje no encontrado.');
        if (body.feedback_id && all().some((item) => item.feedback_id === body.feedback_id)) conflict('Ese mensaje ya tiene seguimiento.');
        const id = newId('i');
        const at = new Date().toISOString();
        all().unshift({ id, ...data, feedback_id: body.feedback_id || null, created_at: at, updated_at: at });
        commit(user, 'prospect.create', id, { name: data.name });
        return { id };
    });
    route('PUT', '/api/admin/prospects/:id', ({ id }, body) => {
        const user = authorize('sales');
        const item = all().find((known) => known.id === id) ?? notFound('Institución no encontrada.');
        const data = input(body);
        checkVersion(item, body);
        const moved = item.stage !== data.stage;
        Object.assign(item, data, { updated_at: new Date().toISOString() });
        commit(user, 'prospect.update', id, { name: data.name, ...(moved ? { stage: data.stage } : {}) });
        return { ok: true };
    });
    route('DELETE', '/api/admin/prospects/:id', ({ id }) => {
        const user = authorize('sales');
        const item = all().find((known) => known.id === id) ?? notFound('Institución no encontrada.');
        all().splice(all().indexOf(item), 1);
        commit(user, 'prospect.delete', id, { name: item.name });
        return { ok: true };
    });

    const checkMonth = (month) => (isMonth(month) ? month : fail(400, 'Ese mes no es válido.', 'month'));
    route('GET', '/api/admin/goals', (params, body, query) => {
        authorize('sales');
        const month = checkMonth(query.get('month') || thisMonth());
        const data = load();
        const near = [month, moveMonth(month, 1)];
        const orders = data.orders.filter((order) => ['paid', 'refunded'].includes(order.status) && order.paid_at && [order.paid_at, order.refunded_at].some((at) => at && near.includes(at.slice(0, 7)))).map((order) => ({ ...order, items: orderItems(data, order) }));
        const { courses = null, paths = null, total = null } = withExamples('income_goals').find((item) => item.month === month) ?? {};
        // En la demostración todos los pedidos son de prueba: ahí sí se suman.
        return { month, income: monthIncome({ orders, payments: [], paths: data.paths, month, tests: true }), goals: { courses, paths, total } };
    });
    route('PUT', '/api/admin/goals/:month', ({ month }, body) => {
        const user = authorize('sales');
        const goals = Object.fromEntries(GOALS.map(([key]) => [key, body[key] === '' || body[key] == null ? null : Math.round(Number(body[key]) * 100)]));
        const wrong = Object.entries(goals).find(([, value]) => value !== null && !(value >= 0));
        if (wrong) fail(400, 'El precio no es válido.', wrong[0]);
        const list = withExamples('income_goals');
        const before = list.findIndex((item) => item.month === checkMonth(month));
        if (before >= 0) list.splice(before, 1);
        list.push({ month, ...goals });
        commit(user, 'goal.save', month, goals);
        return { ok: true };
    });
}
