// Organizaciones en la demostración: las mismas reglas que OrganizationService y requests/organizations.js del servidor. No sale
// ningún correo y el enlace de invitación es de ejemplo.
import { lazyExamples, load, newId, withExamples } from './store.js';
import { PLANS } from '../../../js/organization-plans.js';
import { courseState } from '../../core/format.js';

const daysFrom = (days) => new Date(Date.now() + days * 864e5).toISOString();
lazyExamples({ organizations: (tr) => [{
    id: 'demo-org1', name: tr('Campamento Roble (ejemplo)', 'Oak Camp (example)'), contact: null, plan: 'pilot', seats: 15, active: 1, ends_at: daysFrom(75), notes: null, created_by: 'demo-admin', created_at: daysFrom(-15), courses: ['campo', 'biodiversidad'],
    team: [{ user_id: 'demo-u1', role: 'director', seat: false, joined_at: daysFrom(-14) }, { user_id: 'demo-u2', role: 'staff', seat: true, joined_at: daysFrom(-10) }, { user_id: 'demo-u3', role: 'staff', seat: true, joined_at: daysFrom(-9) }],
    invitations: [{ id: 'demo-inv1', email: 'equipo@example.com', role: 'staff', created_at: daysFrom(-3), expires_at: daysFrom(11) }]
}] });

const linkTo = (code) => `${location.origin}${location.pathname.replace(/admin(\.html)?$/, '')}campus.html#organizacion/${code}`;
const invitationView = (row) => ({ ...row, link: row.expires_at >= new Date().toISOString() ? linkTo(`enlace-de-demostracion-${row.id}`) : null });

export function organizationRoutes({ route, authorize, fail, notFound, conflict, checkUnchanged, commit, text, email, oneOf, onOff, isoDate, numeric, now, userName }) {
    // Una persona cuya cuenta se borró sale también del equipo.
    const all = () => withExamples('organizations').map((item) => { item.team = item.team.filter((member) => userName(load(), member.user_id)); return item; });
    const find = (id) => all().find((item) => item.id === id) ?? notFound('Organización no encontrada.');
    const seatsUsed = (item) => item.team.filter((member) => member.seat).length;
    const pending = (invitations) => invitations.map(invitationView).find((entry) => entry.role === 'director' && entry.link)?.link ?? null;
    const row = ({ team, invitations, ...item }) => ({ ...item, director_link: pending(invitations), join_link: linkTo(`equipo-de-demostracion-${item.id}`), active: Boolean(item.active), courses: item.courses ?? [], used: seatsUsed({ team }), people: team.length, directors: team.filter((member) => member.role === 'director').length });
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
    const input = (body, before) => {
        const seats = numeric(body.seats);
        if (!Number.isInteger(seats) || seats < 1 || seats > 5000) fail(400, 'Escribe cuántos empleados incluye (de 1 a 5000).', 'seats');
        return { name: text(body.name, 'name', { min: 2, max: 120, required: true }), contact: text(body.contact, 'contact', { max: 200 }) || null, plan: oneOf(body.plan, Object.keys(PLANS), 'plan'), seats, active: onOff(body.active, 'active'), ends_at: isoDate(body.ends_at, 'ends_at'), notes: text(body.notes, 'notes', { max: 1000 }) || null, courses: track(body.courses, before) };
    };

    route('GET', '/api/admin/organizations', () => { authorize('sales'); return { organizations: all().map(row) }; });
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
        checkUnchanged(body.before, row(item), { ...data, active: Boolean(data.active) });
        if (data.seats < seatsUsed(item)) conflict('Hay más personas en el equipo que ese número. Primero hay que sacar a quien ya no esté.', 'seats');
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
