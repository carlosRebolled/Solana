// Organizaciones en la demostración: las mismas reglas que OrganizationService y requests/organizations.js del servidor. No sale
// ningún correo y el enlace de invitación es de ejemplo.
import { lazyExamples, load, newId, withExamples } from './store.js';
import { boardOf, PILOT_STEPS } from '../../../js/team-rules.js';
import { PLANS } from '../../../js/organization-plans.js';
import { exampleCases, exampleConsents } from './organization-cases.js';
import { CONSENT_VERSION, consentPlain } from '../../../js/consent-text.js';
import { businessDaysAfter, courseState, schoolDay } from '../../core/format.js';

const daysFrom = (days) => new Date(Date.now() + days * 864e5).toISOString();
lazyExamples({ organizations: (tr) => [{
    id: 'demo-org1', name: tr('Campamento Roble (ejemplo)', 'Oak Camp (example)'), contact: null, plan: 'pilot', seats: 15, active: 1, ends_at: daysFrom(75), notes: null, created_by: 'demo-admin', created_at: daysFrom(-15), courses: ['campo', 'biodiversidad'],
    team: [{ user_id: 'demo-u1', role: 'director', seat: false, joined_at: daysFrom(-14) }, { user_id: 'demo-u2', role: 'staff', seat: true, joined_at: daysFrom(-10) }, { user_id: 'demo-u3', role: 'staff', seat: true, joined_at: daysFrom(-9), waiting: true }],
    minors: true, consents: exampleConsents(tr, daysFrom),
    steps: { kickoff: daysFrom(-14), track: daysFrom(-13), invited: daysFrom(-10), survey: daysFrom(-12) }, surveys: [{ moment: 'start', hours: 14, reports: null, satisfaction: null, renew: null, comment: '', at: daysFrom(-12) }],
    payments: [{ id: 'SOL-DEMO000001', plan: 'pilot', seats: 15, cents: 23760, method: 'paypal', reference: '', paidOn: daysFrom(-15).slice(0, 10), from: daysFrom(-15).slice(0, 10), to: daysFrom(75).slice(0, 10), voided: false }],
    support_minutes: 60, cases: exampleCases(tr, daysFrom(0)),
    invitations: [{ id: 'demo-inv1', email: 'equipo@example.com', role: 'staff', created_at: daysFrom(-3), expires_at: daysFrom(11) }]
}] });

const linkTo = (code) => `${location.origin}${location.pathname.replace(/admin(\.html)?$/, '')}campus.html#organization/${code}`;
const invitationView = (row) => ({ ...row, link: row.expires_at >= new Date().toISOString() ? linkTo(`enlace-de-demostracion-${row.id}`) : null });

export function organizationRoutes({ route, authorize, fail, notFound, conflict, checkUnchanged, commit, text, email, oneOf, onOff, isoDate, numeric, now, userName }) {
    // Una persona cuya cuenta se borró sale también del equipo.
    const all = () => withExamples('organizations').map((item) => { item.team = item.team.filter((member) => userName(load(), member.user_id)); return item; });
    const find = (id) => all().find((item) => item.id === id) ?? notFound('Organización no encontrada.');
    const seatsUsed = (item) => item.team.filter((member) => member.seat).length;
    const pending = (invitations) => invitations.map(invitationView).find((entry) => entry.role === 'director' && entry.link)?.link ?? null;
    const row = ({ team, invitations, cases = [], consents = [], steps: _steps, surveys: _surveys, payments: _payments, events: _events, ...item }) => ({ ...item, minors: Boolean(item.minors), consents_waiting: consents.filter((entry) => entry.state === 'signed').length, cases_waiting: cases.filter((entry) => entry.waiting).length, director_link: pending(invitations), join_link: linkTo(`equipo-de-demostracion-${item.id}`), active: Boolean(item.active), courses: item.courses ?? [], used: seatsUsed({ team }), people: team.length, directors: team.filter((member) => member.role === 'director').length });
    // La ruta: sin repetir y solo con cursos abiertos, salvo los que ya tenía.
    const track = (list, before = []) => {
        if (list === undefined) return before;
        if (!Array.isArray(list)) fail(400, 'El campo «courses» no es válido.', 'courses');
        for (const id of list) {
            if (before.includes(id)) continue;
            const course = load().courses.find((item) => item.id === id) ?? notFound('Curso no encontrado.');
            if (courseState(course) !== 'published') conflict('La ruta solo puede llevar cursos que ya estén abiertos.', 'courses');
        }
        return [...new Set(list)];
    };
    const whole = (value, name, max) => { if (value === undefined || value === null || value === '') return null; const number = numeric(value); return Number.isInteger(number) && number >= 0 && number <= max ? number : fail(400, `El campo «${name}» no es válido.`, name); };
    const input = (body, before) => {
        const seats = numeric(body.seats);
        if (!Number.isInteger(seats) || seats < 1 || seats > 5000) fail(400, 'Escribe cuántos empleados incluye (de 1 a 5000).', 'seats');
        return { name: text(body.name, 'name', { min: 2, max: 120, required: true }), contact: text(body.contact, 'contact', { max: 200 }) || null, plan: oneOf(body.plan, Object.keys(PLANS), 'plan'), seats, active: onOff(body.active, 'active'), minors: body.minors === undefined ? 0 : onOff(body.minors, 'minors'), ends_at: isoDate(body.ends_at, 'ends_at'), notes: text(body.notes, 'notes', { max: 1000 }) || null, course_quota: whole(body.course_quota, 'course_quota', 50), monthly_cents: whole(body.monthly_cents, 'monthly_cents', 10000000), courses: track(body.courses, before) };
    };

    route('GET', '/api/admin/organizations', () => { authorize('sales'); return { organizations: all().map(row) }; });
    route('GET', '/api/admin/organizations/business', () => {
        authorize('sales');
        const month = now().slice(0, 7);
        const rows = all().map((item) => {
            const staff = item.team.filter((member) => member.seat && !member.waiting);
            const assigned = staff.length * (item.courses?.length ?? 0);
            return { id: item.id, name: item.name, plan: item.plan, seats: item.seats, active: item.active, ends_at: item.ends_at, created_at: item.created_at, monthly_cents: item.monthly_cents ?? null, people: item.team.filter((member) => member.seat).length, invited: item.invitations.filter((entry) => entry.role === 'staff').length, assigned, started: item.id === 'demo-org1' ? Math.ceil(assigned / 2) : 0, finished: 0, start_days: item.id === 'demo-org1' ? 3 : null, first_assigned: assigned ? item.created_at : null,
                minutes: (item.cases ?? []).flatMap((entry) => entry.messages).filter((entry) => entry.at?.startsWith(month)).reduce((sum, entry) => sum + (entry.minutes ?? 0), 0) };
        });
        return boardOf(rows, all().flatMap((item) => [{ organization_id: item.id, kind: 'started', plan: item.events?.some((entry) => entry.kind === 'converted') ? 'pilot' : item.plan }, ...(item.events ?? []).map((entry) => ({ organization_id: item.id, ...entry }))]));
    });
    route('GET', '/api/admin/organizations/:id/pilot', ({ id }) => { authorize('sales'); const { steps = {}, surveys = [], payments = [] } = find(id); return { pilot: { steps, surveys, payments } }; });
    route('PUT', '/api/admin/organizations/:id/pilot', ({ id }, body) => {
        const user = authorize('sales');
        const item = find(id);
        const step = oneOf(body.step, PILOT_STEPS.map(([key]) => key), 'step');
        item.steps = { ...item.steps };
        if (body.done) item.steps[step] ??= now(); else delete item.steps[step];
        commit(user, 'organization.pilot_step', id, { step });
        return { ok: true };
    });
    route('POST', '/api/admin/organizations/:id/payments', ({ id }, body) => {
        const user = authorize('sales');
        const item = find(id);
        const [paidOn, from, to] = ['paid_on', 'period_from', 'period_to'].map((name) => isoDate(body[name], name)?.slice(0, 10) ?? fail(400, 'Escribe las tres fechas del pago.', name));
        if (to < from) fail(400, 'El período termina antes de empezar.', 'period_to');
        const cents = whole(body.amount_cents, 'amount_cents', 10000000) || fail(400, 'El campo «amount_cents» no es válido.', 'amount_cents');
        const payment = { id: `SOL-${Date.now().toString(36).toUpperCase()}`, plan: item.plan, seats: item.seats, cents, method: oneOf(body.method, ['paypal', 'transfer', 'other'], 'method'), reference: text(body.reference, 'reference', { max: 80 }) || '', paidOn, from, to, voided: false };
        item.payments = [payment, ...item.payments ?? []];
        commit(user, 'organization.payment', id, { payment: payment.id });
        return { id: payment.id };
    });
    route('DELETE', '/api/admin/organizations/:id/payments/:payment', ({ id, payment }) => {
        const user = authorize('sales');
        const row = (find(id).payments ?? []).find((entry) => entry.id === payment && !entry.voided) ?? notFound('Ese pago ya no está o ya se anuló.');
        row.voided = true;
        commit(user, 'organization.payment_void', id, { payment });
        return { ok: true };
    });
    route('GET', '/api/admin/organizations/:id', ({ id }) => {
        authorize('sales');
        const item = find(id);
        return { organization: row(item), members: item.team.map((member) => ({ ...member, full_name: userName(load(), member.user_id)?.full_name ?? '', email: userName(load(), member.user_id)?.email ?? '' })), invitations: item.invitations.map(invitationView) };
    });
    route('POST', '/api/admin/organizations', (params, body) => {
        const user = authorize('sales');
        const data = input(body);
        const id = newId('org');
        withExamples('organizations').unshift({ id, created_by: user.id, created_at: now(), ...data, team: [], invitations: [] });
        commit(user, 'organization.create', id, data);
        return { id };
    });
    route('PUT', '/api/admin/organizations/:id', ({ id }, body) => {
        const user = authorize('sales');
        const item = find(id);
        const data = input(body, item.courses);
        checkUnchanged(body.before, row(item), { ...data, active: Boolean(data.active), minors: Boolean(data.minors) });
        if (data.seats < seatsUsed(item)) conflict('Hay más personas en el equipo que ese número. Primero hay que sacar a quien ya no esté.', 'seats');
        const kind = item.active && !data.active ? 'ended' : item.plan === 'pilot' && data.plan !== 'pilot' ? 'converted' : data.plan !== 'pilot' && item.ends_at && (!data.ends_at || data.ends_at > item.ends_at) ? 'renewed' : null;
        if (kind) item.events = [...item.events ?? [], { kind, plan: data.plan }];
        Object.assign(item, data);
        commit(user, 'organization.update', id, data);
        return { ok: true };
    });
    route('POST', '/api/admin/organizations/:id/directors', ({ id }, body) => {
        const user = authorize('sales');
        const item = find(id);
        const address = email(body.email);
        if (!item.active || (item.ends_at && item.ends_at < now())) conflict('El plan de esta organización no está activo. Escríbenos y lo revisamos.');
        if (item.team.some((member) => member.role === 'director' && userName(load(), member.user_id)?.email.toLowerCase() === address)) return { invited: [], already: [address] };
        item.invitations = [{ id: newId('inv'), email: address, role: 'director', created_at: now(), expires_at: new Date(Date.now() + 14 * 864e5).toISOString() }, ...item.invitations.filter((row) => row.email !== address)];
        commit(user, 'organization.invite', id, { people: 1, role: 'director' });
        return { invited: [{ email: address, sent: false, link: invitationView(item.invitations[0]).link }], already: [] };
    });
    // Los permisos de 16 y 17 años: las mismas reglas que ConsentService.
    const consentLink = (row) => (row.state === 'sent' ? `${location.origin}${location.pathname.replace(/admin(\.html)?$/, '')}permission.html#demo-${row.sent_at.replace(/\D/g, '')}` : null);
    route('GET', '/api/admin/organizations/:id/consents', ({ id }) => {
        authorize('sales');
        const item = find(id);
        return { consents: (item.consents ?? []).map((row) => {
            const user = userName(load(), row.user_id);
            return { id: row.id, user: row.user_id, name: user?.full_name ?? '', email: user?.email ?? '', adultOn: row.adult_on, here: item.team.some((member) => member.user_id === row.user_id), state: row.state, guardian: row.guardian_name, guardianEmail: row.guardian_email, mailed: false, sentAt: row.sent_at, expiresAt: new Date(Date.parse(row.sent_at) + 14 * 864e5).toISOString(),
                signedAt: row.signed_at ?? null, signedName: row.signed_name ?? null, relation: row.relation ?? null, version: row.signed_at ? CONSENT_VERSION : null, document: row.signed_at ? consentPlain({ person: user?.full_name ?? '', organization: item.name, language: 'en' }) : null,
                reviewer: row.reviewed_by ? userName(load(), row.reviewed_by)?.full_name ?? null : null, reviewedAt: row.reviewed_at ?? null, reason: row.reason ?? null, endedAt: null, link: consentLink(row) };
        }) };
    });
    const consentIn = (item, id) => (item.consents ?? []).find((row) => row.id === id) ?? notFound('Permiso no encontrado.');
    route('PUT', '/api/admin/organizations/:id/consents/:consent', ({ id, consent }, body) => {
        const user = authorize('sales');
        const item = find(id);
        const action = oneOf(body.action, ['approve', 'reject'], 'action');
        const reason = action === 'reject' ? text(body.reason, 'reason', { min: 5, max: 500, required: true }) : null;
        const row = consentIn(item, consent);
        if (!(action === 'approve' ? ['signed'] : ['signed', 'approved']).includes(row.state)) conflict('Este permiso ya cambió o la persona salió del equipo. Vuelve a abrir la lista.');
        Object.assign(row, { state: action === 'approve' ? 'approved' : 'rejected', reviewed_by: user.id, reviewed_at: now(), reason });
        const member = item.team.find((entry) => entry.user_id === row.user_id);
        if (member) member.waiting = action !== 'approve';
        commit(user, `organization.consent_${action}`, id, { consent });
        return { ok: true };
    });
    route('POST', '/api/admin/organizations/:id/consents/:consent/send', ({ id, consent }) => {
        const user = authorize('sales');
        const item = find(id);
        const row = consentIn(item, consent);
        if (row.state === 'signed') conflict('El permiso ya está firmado. Solara lo está revisando.');
        if (row.state === 'approved') conflict('El permiso ya está aprobado.');
        if (row.state === 'sent') row.sent_at = now();
        else item.consents.unshift({ id: newId('consent'), user_id: row.user_id, adult_on: row.adult_on, state: 'sent', guardian_name: row.guardian_name, guardian_email: row.guardian_email, sent_at: now() });
        commit(user, 'organization.consent_send', id, { consent });
        return { sent: false };
    });
    // La asesoría: las mismas reglas que AdviceService del servidor.
    const schoolMonth = () => schoolDay(now()).slice(0, 7);
    const spent = (item) => (item.cases ?? []).flatMap((entry) => entry.messages.filter((one) => schoolDay(one.at).startsWith(schoolMonth()) && (!entry.accepted_at || one.at < entry.accepted_at))).reduce((sum, one) => sum + one.minutes, 0);
    const settle = (item) => {
        const waiting = (item.cases ?? []).filter((entry) => entry.waiting).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
        if (waiting.length && !waiting.some((entry) => entry.due_on)) waiting[0].due_on = businessDaysAfter(now(), item.support_minutes && spent(item) >= item.support_minutes ? 3 : 1);
    };
    route('GET', '/api/admin/organizations/:id/cases', ({ id }) => {
        authorize('sales');
        const item = find(id);
        settle(item);
        const cases = [...item.cases ?? []].sort((a, b) => b.waiting - a.waiting || b.updated_at.localeCompare(a.updated_at));
        return { cases: cases.map((entry) => ({ id: entry.id, title: entry.title, state: entry.state, waiting: entry.waiting, dueOn: entry.due_on, at: entry.created_at, acceptedAt: entry.accepted_at, messages: entry.messages.map(({ author, ...one }) => ({ ...one, name: userName(load(), author)?.full_name ?? null })) })), minutes: spent(item), limit: item.support_minutes ?? null, projects: { used: 0, limit: PLANS[item.plan].projects ?? null } };
    });
    route('POST', '/api/admin/organizations/:id/cases/:case/messages', ({ id, case: caseId }, body) => {
        const user = authorize('sales');
        const item = find(id);
        const entry = item.cases?.find((one) => one.id === caseId) ?? notFound('Consulta no encontrada.');
        const reply = text(body.body, 'body', { min: 2, max: 3000, required: true });
        const minutes = numeric(body.minutes);
        if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600) fail(400, '«minutes» debe estar entre 0 y 600.', 'minutes');
        const action = oneOf(body.action, ['answer', 'propose', 'done'], 'action');
        if (entry.state === 'done') conflict('Esa consulta ya se cerró.');
        if (action === 'propose' && entry.state !== 'question') conflict('Ya es un trabajo a la medida.');
        entry.messages.push({ solara: true, author: user.id, body: reply, at: now(), minutes });
        Object.assign(entry, { waiting: false, due_on: null, updated_at: now(), state: { answer: entry.state, propose: 'proposed', done: 'done' }[action] });
        settle(item);
        commit(user, 'organization.case_reply', id, { action, minutes });
        return { ok: true };
    });
    route('PUT', '/api/admin/organizations/:id/support', ({ id }, body) => {
        const user = authorize('sales');
        const item = find(id);
        const minutes = body.minutes === null || body.minutes === '' ? null : numeric(body.minutes);
        if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 6000)) fail(400, '«minutes» debe estar entre 1 y 6000.', 'minutes');
        item.support_minutes = minutes;
        commit(user, 'organization.support', id, { minutes });
        return { ok: true };
    });
    route('DELETE', '/api/admin/organizations/:id', ({ id }) => {
        const user = authorize('sales');
        const item = find(id);
        if (item.team.length) {
            item.active = 0;
            commit(user, 'organization.disable', id, { name: item.name });
            return { ok: true, disabled: true };
        }
        load().organizations = all().filter((other) => other !== item);
        commit(user, 'organization.delete', id, { name: item.name });
        return { ok: true };
    });
}
