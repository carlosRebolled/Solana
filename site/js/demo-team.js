// Demostración: un campamento de ejemplo para ver el campus de dirección y el del equipo sin servidor. Los datos son inventados, viven en
// la memoria de la página y vuelven a empezar al recargarla. `demoTeamApi` responde lo mismo que /api/me/organizations.
import { tr } from './ui.js';
import { courses, englishCourses } from './data.js';
import { demoTalk, demoUnread } from './demo-talk.js';

const DIRECTOR = 'demo-direccion';
const STUDENT = 'demo-equipo';
const NAME = 'Oak Camp';
const at = (days) => new Date(Date.now() + days * 864e5).toISOString();
// El día de Costa Rica, como el del servidor: de noche, el día UTC ya es el siguiente.
const dayIn = (days) => new Date(Date.now() - 6 * 36e5 + days * 864e5).toISOString().slice(0, 10);

// Las fechas del estudiante de ejemplo son propias; si en la demostración se cambian las de un curso, valen las nuevas.
const OWN_DAYS = { campo: 12, sendero: 30 };
const dated = new Set();
const windowOf = (id) => { const { opensOn, dueOn } = team.track.find((row) => row.id === id); return dated.has(id) ? { opensOn, dueOn } : { opensOn: null, dueOn: dayIn(OWN_DAYS[id]) }; };
export const demoTeams = () => [{ id: DIRECTOR, name: NAME, role: 'director', courses: [] }, { id: STUDENT, name: NAME, role: 'staff', courses: ['campo', 'sendero'], windows: ['campo', 'sendero'].map((course) => ({ course, ...windowOf(course) })) }];

const TITLES = { campo: ['Fundamentos de trabajo de campo', 'Fieldwork fundamentals'], sendero: ['Lectura del paisaje', 'Reading the landscape'], biodiversidad: ['Observación de biodiversidad', 'Observing biodiversity'] };
const WORKS = { campo: [['Examen final', 'Final exam', 'quiz'], ['Bitácora de campo', 'Field logbook', 'field']], sendero: [['Examen final', 'Final exam', 'quiz']], biodiversidad: [['Examen final', 'Final exam', 'quiz'], ['Lista de especies', 'Species list', 'field']] };
const title = ([titleEs, titleEn]) => ({ titleEs, titleEn });
// Las clases del catálogo de ejemplo, con el día que les puso quien dirige (o ninguno).
const planFor = (id, days) => (courses.find((course) => course.id === id)?.lessons ?? []).map(([titleEs], index) => ({ id: `${id}-${index + 1}`, titleEs, titleEn: englishCourses[id]?.[2]?.[index]?.[0] ?? titleEs, dueOn: days[index] === undefined ? null : dayIn(days[index]) }));
const courseOf = (id, everyone, dueOn, days = []) => ({ id, ...title(TITLES[id]), lessons: 2, everyone, dueOn, opensOn: null, plan: planFor(id, days) });

// `grades`: una por tarea; null si falta entregarla.
function row(course, done, grades = [], { late = false, days = -3, topics = [], folio = null } = {}) {
    const known = grades.filter((grade) => grade !== null && grade !== undefined);
    return {
        course, done, lessons: 2, lastAt: done ? at(days) : null, studied: done ? [dayIn(days)] : [], assignedAt: at(-30), late, state: folio ? 'finished' : done ? 'started' : 'new',
        grade: known.length ? Math.round(known.reduce((sum, grade) => sum + grade, 0) / known.length) : null, topics: topics.map(title), folio, finishedAt: folio ? at(days) : null,
        works: WORKS[course].map((work, index) => ({ ...title(work), kind: work[2], status: grades[index] === undefined || grades[index] === null ? 'todo' : 'graded', grade: grades[index] ?? null, submittedAt: grades[index] ? at(days) : null }))
    };
}
const person = (id, name, joined, courses, extra = {}) => ({ id: `demo-${id}`, name, email: `${id}@example.com`, role: 'staff', seat: true, joinedAt: at(joined), courses, ...extra });

const team = {
    track: [courseOf('campo', true, dayIn(-2), [-9, -4]), courseOf('sendero', false, dayIn(5), [1, 4]), { ...courseOf('biodiversidad', false, dayIn(20)), opensOn: dayIn(10) }],
    members: [
        person('direccion', 'James Mitchell', -60, [], { role: 'director', seat: false }),
        person('hannah', 'Hannah Reed', -40, [row('campo', 2, [94, 90], { days: -6, folio: 'SFS-DEMO-CAMP' }), row('sendero', 1, [], { days: -1 })]),
        person('ryan', 'Ryan Anderson', -38, [row('campo', 1, [], { late: true, days: -9 })]),
        person('olivia', 'Olivia Carter', -20, [row('campo', 2, [72, 85], { days: -4, folio: 'SFS-DEMO-CAMP', topics: [['Notas de campo', 'Field notes']] }), row('sendero', 0)]),
        person('daniel', 'Daniel Parker', -30, [row('campo', 2, [88, 96], { days: -8, folio: 'SFS-DEMO-CAMP' }), row('sendero', 2, [91], { days: -2, folio: 'SFS-DEMO-CAMP' })]),
        person('emily', 'Emily Foster', -28, [row('campo', 2, [97, 92], { days: -5, folio: 'SFS-DEMO-CAMP' }), row('sendero', 1, [], { days: -1 })]),
        person('ethan', 'Ethan Brooks', -12, [row('campo', 2, [81, 78], { days: -3, folio: 'SFS-DEMO-CAMP' }), row('sendero', 2, [70], { days: -1, topics: [['Leer una cuenca', 'Reading a watershed']] })]),
        person('tyler', 'Tyler Richardson', -15, [row('campo', 0, [], { late: true })]),
        // Tiene 16 años: su lugar está guardado, pero falta que su familia firme.
        person('grace', 'Grace Phillips', -2, [], { permission: 'sent' })
    ],
    invitations: [], seasonOn: dayIn(24),
    notices: [{ id: 'demo-aviso', title: ['Reunión del equipo el lunes a las 8', 'Staff meeting on Monday at 8'], body: ['Nos vemos en el comedor. Traigan terminada la primera clase de su curso.', 'We’ll meet in the dining hall. Please finish the first lesson of your course before then.'], group: null, author: 'James Mitchell', at: at(-2), people: ['hannah', 'ryan', 'olivia', 'daniel', 'emily', 'ethan', 'tyler'].map((id, index) => ({ id: `demo-${id}`, readAt: index % 3 === 1 || id === 'tyler' ? null : at(-1) })) }],
    records: [{ person: 'demo-jason', name: 'Jason Coleman', email: 'jason@example.com', here: false, course: 'campo', ...title(TITLES.campo), done: 2, lessons: 2, state: 'finished', grade: 90, folio: 'SFS-DEMO-CAMP', finishedAt: at(-45), closedAt: at(-35) }]
};
for (const [id, group] of [['hannah', 'North cabin'], ['ryan', 'North cabin'], ['olivia', 'Kitchen'], ['daniel', 'Trail guides'], ['emily', 'Trail guides'], ['ethan', 'Trail guides'], ['tyler', 'Kitchen']]) team.members.find((row) => row.id === `demo-${id}`).group = group;
// Metas y manuales de ejemplo. Los nombres están en los dos idiomas; lo que se escriba aquí queda como se escribió.
const growth = {
    manuals: [{ id: 'demo-manual', title: ['Manual del personal', 'Staff handbook'], file: { name: 'staff-handbook.pdf', size: 0 }, publishOn: dayIn(-9), readers: ['demo-hannah', 'demo-daniel', 'demo-emily'] },
        { id: 'demo-manual-2', title: ['Manual de cocina', 'Kitchen handbook'], file: { name: 'kitchen-handbook.pdf', size: 0 }, publishOn: dayIn(6), readers: [] }],
    former: [{ email: 'jason@example.com', name: 'Jason Coleman', leftAt: at(-35) }], autoRemind: true, quota: null,
    subscription: { open: true, test: true, current: { plan: 'professional', every: 'quarter', status: 'active', nextOn: dayIn(31), pausesOn: null } }
};
for (const member of team.members) Object.assign(member, { endsOn: member.id === 'demo-ethan' ? dayIn(85) : null, returning: ['demo-daniel', 'demo-hannah'].includes(member.id) });
const ownManualReads = new Set();
// Un PDF de una hoja, para que los manuales de ejemplo se puedan descargar.
function samplePdf(title) {
    const words = `BT /F 24 Tf 72 700 Td (${title}) Tj 0 -32 Td /F 12 Tf (Sample file from the Solara demo.) Tj ET`;
    const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Count 1 /Kids [3 0 R] >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${words.length} >>\nstream\n${words}\nendstream`];
    let text = '%PDF-1.4\n';
    const starts = parts.map((part, index) => { const start = text.length; text += `${index + 1} 0 obj\n${part}\nendobj\n`; return start; });
    const table = text.length;
    return new Blob([`${text}xref\n0 6\n0000000000 65535 f \n${starts.map((start) => `${String(start).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`], { type: 'application/pdf' });
}
const manualsNow = () => spoken(growth.manuals, 'title').map((row, index) => {
    const saved = growth.manuals[index];
    if (!saved.url) { const file = samplePdf(saved.title[1]); saved.url = URL.createObjectURL(file); saved.file.size = file.size; }
    return { ...row, url: saved.url, file: saved.file, published: saved.publishOn <= dayIn(0) };
});
const spoken = (list, key) => list.map((entry) => ({ ...entry, [key]: Array.isArray(entry[key]) ? tr(...entry[key]) : entry[key] }));
const growthNow = () => ({ ...growth, manuals: manualsNow(), surveys: [], subscription: growth.subscription, payments: [{ id: 'SOL-DEMO000001', plan: 'professional', seats: 25, cents: 26700, method: 'paypal', reference: '', paidOn: dayIn(-60), from: dayIn(-60), to: dayIn(31) }] });
const LISTS = { manuals: 'manuals' };
function plan(method, part, id, what, body) {
    if (part === 'places') { for (const member of team.members.filter((entry) => body.people.includes(entry.id))) member.endsOn = body.value; return { assigned: 0 }; }
    if (part === 'auto-remind') { growth.autoRemind = body.on; return {}; }
    if (part === 'next-season') {
        const days = team.seasonOn ? Math.round((Date.parse(body.season_on) - Date.parse(team.seasonOn)) / 864e5) : 0;
        const move = (day) => (day ? new Date(Date.parse(day) + days * 864e5).toISOString().slice(0, 10) : day);
        for (const course of team.track) { course.dueOn = move(course.dueOn); for (const lesson of course.plan) lesson.dueOn = move(lesson.dueOn); }
        for (const entry of checklist) { entry.dueOn = move(entry.dueOn); entry.done.clear(); }
        for (const member of team.members) member.returning = true;
        team.seasonOn = body.season_on;
        return { shift: days };
    }
    const list = growth[LISTS[part]];
    if (what === 'read') { ownManualReads.add(id); return {}; }
    if (method === 'DELETE') {
        list.splice(list.findIndex((entry) => entry.id === id), 1);
        return {};
    }
    if (part === 'manuals' && id) { list.find((entry) => entry.id === id).publishOn = body.publish_on ?? dayIn(0); return {}; }
    const fields = { manuals: () => ({ title: body.title, url: body.href, file: { name: body.name, size: body.size }, publishOn: body.publish_on ?? dayIn(0), readers: [] }) }[part]();
    if (id) Object.assign(list.find((entry) => entry.id === id), fields); else list.push({ id: `demo-${Date.now()}`, ...fields });
    return {};
}
let ownRead = null; // cuándo marcó «Enterado» la cuenta de demostración
const reminded = new Set();
const congratulated = new Set();
// El calendario de ejemplo, además de las clases: tareas (`done`: quién la marcó), un evento, una llamada y una nota.
const checklist = [[['Leer el manual del personal', 'Read the staff handbook'], 8, null, ['hannah', 'daniel', 'emily', 'olivia', 'ethan']], [['Confirmar el día de llegada', 'Confirm your arrival day'], 12, null, ['hannah', 'daniel', 'emily']], [['Revisar el inventario de la cocina', 'Check the kitchen inventory'], 20, 'Kitchen', []], [['Guiar una caminata corta', 'Lead a short walk'], 22, null, ['hannah', 'daniel'], true]]
    .map(([title, days, group, done, inPerson = false], index) => ({ inPerson, id: `demo-lista-${index}`, title, dueOn: dayIn(days), group, done: new Set(done.map((id) => `demo-${id}`)) }))
    .concat([
        { kind: 'call', title: ['Llamada de bienvenida', 'Welcome call'], days: 5, startsAt: '09:00', endsAt: '09:30', detail: ['Trae tus dudas sobre la primera semana.', 'Bring your questions about the first week.'] },
        { kind: 'event', title: ['Reunión del equipo', 'Staff meeting'], days: 10, startsAt: '08:00', endsAt: '10:00', detail: ['En el comedor.', 'In the dining hall.'] },
        { kind: 'note', title: ['Entregar la hoja de ruta en clase', 'Hand in the route sheet in class'], days: 15 }
    ].map(({ days, ...entry }, index) => ({ group: null, inPerson: false, id: `demo-fecha-${index}`, dueOn: dayIn(days), done: new Set(), ...entry })));
const ownDone = new Set();
// La asesoría de ejemplo: una propuesta por confirmar, una consulta con plazo y una cerrada. En la demostración nadie responde.
const line = (days, solara, body) => ({ solara, name: solara ? 'Solara' : 'James Mitchell', body, at: at(days) });
const workday = (days) => { const date = new Date(dayIn(days) + 'T12:00'); while (date.getDay() % 6 === 0) date.setDate(date.getDate() + 1); return date.toLocaleDateString('en-CA'); };
const cases = [
    { id: 'demo-caso-1', category: 'program', title: ['Revisar nuestro manual del personal', 'Review our staff handbook'], state: 'proposed', waiting: false, dueOn: null, messages: [line(-3, false, ['¿Pueden revisar nuestro manual y decirnos qué falta?', 'Could you review our handbook and tell us what is missing?']), line(-2, true, ['Sí. Lo leeríamos completo y te mandaríamos nuestras notas en una semana. Es un trabajo a la medida: ¿lo confirmas?', 'Yes. We would read all of it and send you our notes within a week. This is custom work: do you confirm?'])] },
    { id: 'demo-caso-2', category: 'courses', title: ['Qué curso conviene para la cocina', 'Which course suits the kitchen'], state: 'question', waiting: true, dueOn: workday(1), messages: [line(0, false, ['El equipo de cocina casi no sale al campo. ¿Con cuál empezamos?', 'The kitchen team rarely goes into the field. Which one should we start with?'])] },
    { id: 'demo-caso-3', category: 'platform', title: ['Cambiar la fecha de un curso', 'Changing a course date'], state: 'done', waiting: false, dueOn: null, messages: [line(-20, false, ['¿Se pierde el avance si cambio la fecha?', 'Is progress lost if I change the date?']), line(-19, true, ['No. Solo cambia la fecha; el avance se queda igual.', 'No. Only the date changes; progress stays as it is.'])] }
];
const say = (text) => (Array.isArray(text) ? tr(...text) : text);
const adviceNow = () => ({ cases: cases.map((entry) => ({ ...entry, title: say(entry.title), messages: entry.messages.map((one) => ({ ...one, body: say(one.body) })) })), days: 1, backOn: null, projects: { used: cases.filter((entry) => entry.state === 'accepted').length, limit: 2, renewsOn: (() => { const now = new Date(); return new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3 + 3, 1).toLocaleDateString('en-CA'); })() } });
const listFor = (who) => [...checklist].sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9') || (a.startsAt ?? '').localeCompare(b.startsAt ?? '')).filter((entry) => !who || !entry.private).filter((entry) => !who || !entry.group || entry.group === who).map(({ done, title, detail = null, ...entry }) => ({ kind: 'task', startsAt: null, endsAt: null, link: null, private: false, ...entry, title: say(title), detail: detail && say(detail),
    ...(who ? { doneAt: ownDone.has(entry.id) ? at(0) : null } : { people: entry.private ? [{ id: 'demo', doneAt: done.has('demo') ? at(0) : null }] : team.members.filter((row) => row.role === 'staff' && !row.permission && (!entry.group || row.group === entry.group)).map((row) => ({ id: row.id, doneAt: done.has(row.id) ? at(-1) : null })) }) }));
const asked = [{ id: 'demo-pedido', person: 'demo-olivia', name: 'Olivia Carter', course: 'sendero', message: ['¿Puedo terminarlo unos días después? Esta semana cubro dos turnos en la cocina.', 'Could I finish this a few days later? I’m covering two kitchen shifts this week.'], at: at(-1) }];
let ownAsked = [];
const askedFor = () => asked.map((entry) => ({ ...entry, message: Array.isArray(entry.message) ? tr(...entry.message) : entry.message }));
// El aviso de ejemplo está en los dos idiomas; los que se escriben aquí, como se escribieron.
const said = (notice) => ({ ...notice, title: Array.isArray(notice.title) ? tr(...notice.title) : notice.title, body: Array.isArray(notice.body) ? tr(...notice.body) : notice.body });
const used = () => team.members.filter((member) => member.seat).length;
const shared = (role) => ({ name: NAME, role, open: true, pausesAt: null, directors: team.members.filter((member) => member.role === 'director').map((member) => member.name) });

// El avance de la cuenta de demostración es el de verdad: sale de las clases que marque en este navegador.
function own(items) {
    const item = items.find((entry) => entry.id === 'campo');
    const mine = row('campo', item?.completed ?? 0, [], { days: 0 });
    return { ...mine, lessons: item?.total ?? 2, state: item?.status === 'done' ? 'finished' : item?.completed ? 'started' : 'new' };
}

// El estudiante de ejemplo empezó después, con sus propias fechas; si en la demostración se cambian las de un curso, ve las nuevas.
const moved = new Set();
const ownCourse = (id, dueOn, days) => ({ ...courseOf(id, true, dueOn, days), ...windowOf(id), ...(moved.has(id) ? { plan: structuredClone(team.track.find((row) => row.id === id).plan) } : {}) });

function change(method, [part, id, what, who], body, student) {
    if (part in LISTS || ['places', 'auto-remind', 'next-season'].includes(part)) return plan(method, part, id, what, body);
    if (part === 'subscription') { growth.subscription.current = method === 'DELETE' ? { ...growth.subscription.current, status: 'cancelled' } : { plan: body.plan, every: body.every, status: 'active', nextOn: dayIn(body.every === 'year' ? 365 : 91), pausesOn: null }; return {}; }
    if (part === 'season') { team.seasonOn = body.season_on; return {}; }
    if (part === 'groups') { for (const member of team.members.filter((entry) => body.people.includes(entry.id))) member.group = body.group || null; return {}; }
    if (part === 'reminders') {
        const pending = team.members.filter((entry) => body.people.includes(entry.id) && entry.courses.some((one) => one.state !== 'finished'));
        const fresh = pending.filter((entry) => !reminded.has(entry.id));
        for (const entry of fresh) reminded.add(entry.id);
        return { sent: fresh.length, already: pending.length - fresh.length, done: body.people.length - pending.length };
    }
    if (part === 'congrats') { const key = `${body.person}/${body.course}`; const sent = !congratulated.has(key); congratulated.add(key); return { sent }; }
    if (part === 'tasks' && student) { if (body.done) ownDone.add(id); else ownDone.delete(id); return {}; }
    if (part === 'tasks' && what === 'people') { const { done } = checklist.find((entry) => entry.id === id); if (body.done) done.add(who); else done.delete(who); return {}; }
    if (part === 'tasks' && method === 'DELETE') { checklist.splice(checklist.findIndex((entry) => entry.id === id), 1); return {}; }
    if (part === 'tasks' && what === 'done') { const { done } = checklist.find((entry) => entry.id === id); if (body.done) done.add('demo'); else done.delete('demo'); return {}; }
    if (part === 'tasks') {
        const fields = { kind: body.kind, title: body.title.trim(), dueOn: body.due_on, startsAt: body.starts_at, endsAt: body.ends_at, link: body.link, detail: body.detail, group: body.group || null, private: body.private, inPerson: body.in_person };
        if (id) Object.assign(checklist.find((entry) => entry.id === id), fields); else checklist.push({ id: `demo-${Date.now()}`, ...fields, done: new Set() });
        return {};
    }
    if (part === 'cases') {
        const found = cases.find((entry) => entry.id === id);
        if (!id) cases.unshift({ id: `demo-${Date.now()}`, title: body.title.trim(), category: body.category, state: 'question', waiting: true, dueOn: cases.some((entry) => entry.waiting) ? null : workday(1), messages: [line(0, false, body.body.trim())] });
        else if (what?.startsWith('files')) Object.assign(found, { waiting: true, messages: [...found.messages, { ...line(0, false, body.name), file: { id: '', href: '#advice', name: body.name, size: body.size } }] });
        else if (what === 'messages') Object.assign(found, { waiting: true, messages: [...found.messages, line(0, false, body.body.trim())] });
        else Object.assign(found, { state: { accept: 'accepted', decline: 'question', close: 'done' }[body.action], waiting: false, dueOn: null });
        return {};
    }
    if (part === 'requests' && student) {
        if (ownAsked.length >= 3) throw new Error(tr('Ya tienes 3 pedidos sin responder. Espera la respuesta antes de escribir otro.', 'You already have 3 unanswered requests. Wait for a reply before writing another one.'));
        ownAsked = [{ id: `demo-${Date.now()}`, course: body.course || null, message: body.message.trim(), at: at(0), reply: '', answeredAt: null, answeredBy: null }, ...ownAsked];
        return {};
    }
    if (part === 'requests') { asked.splice(asked.findIndex((entry) => entry.id === id), 1); return {}; }
    if (part === 'notes' && student) { ownRead = at(0); return {}; }
    if (part === 'notes' && method === 'DELETE') { team.notices = team.notices.filter((entry) => entry.id !== id); return {}; }
    if (part === 'notes') {
        if (body.title.trim().length < 3) throw new Error(tr('Escribe un título de al menos 3 letras.', 'Enter a title of at least 3 letters.'));
        const people = team.members.filter((entry) => entry.role === 'staff' && !entry.permission && (!body.group || entry.group === body.group)).map((entry) => ({ id: entry.id, readAt: null }));
        team.notices.unshift({ id: `demo-${Date.now()}`, title: body.title.trim(), body: body.body.trim(), group: body.group || null, author: 'James Mitchell', at: at(0), people });
        return { people: people.length };
    }
    const member = team.members.find((entry) => entry.id === id);
    if (part === 'courses' && what === 'lessons') {
        const { plan } = team.track.find((entry) => entry.id === id);
        for (const { lesson, due_on: dueOn } of body.dates) plan.find((entry) => entry.id === lesson).dueOn = dueOn;
        moved.add(id);
        return { changed: body.dates.length, people: team.members.filter((entry) => entry.courses.some((one) => one.course === id)).length };
    }
    if (part === 'courses' && what === 'due') {
        const own = team.members.find((entry) => entry.id === body.person).courses.find((one) => one.course === id);
        Object.assign(own, { dueOn: body.due_on ?? undefined, extended: Boolean(body.due_on), late: !body.due_on && own.state !== 'finished' && team.track.find((entry) => entry.id === id).dueOn < dayIn(0) });
        return {};
    }
    if (part === 'courses') {
        const course = team.track.find((entry) => entry.id === id);
        Object.assign(course, { everyone: body.everyone, dueOn: body.due_on, opensOn: body.opens_on ?? null });
        dated.add(id);
        let added = 0;
        for (const entry of team.members.filter((one) => one.seat && !one.permission)) {
            const has = entry.courses.some((one) => one.course === id);
            if (body.everyone || body.people.includes(entry.id)) { if (!has) { entry.courses.push(row(id, 0)); added += 1; } } else entry.courses = entry.courses.filter((one) => one.course !== id);
        }
        return { people: team.members.filter((entry) => entry.courses.some((one) => one.course === id)).length, added };
    }
    if (part === 'members' && what === 'consent') return { sent: false };
    if (part === 'members' && member?.id === 'demo-direccion') throw new Error(tr('La organización necesita al menos una persona que la dirija.', 'The organization needs at least one director.'));
    if (part === 'members') { if (method === 'DELETE') team.members.splice(team.members.indexOf(member), 1); else Object.assign(member, body); return {}; }
    if (part === 'invitations' && method === 'DELETE') { team.invitations = team.invitations.filter((entry) => entry.id !== id); return {}; }
    if (part === 'invitations') {
        team.invitations = [...body.emails.map((email) => ({ id: `demo-${email}`, email, role: body.role, createdAt: at(0), expired: false })), ...team.invitations.filter((entry) => !body.emails.includes(entry.email))];
        return { invited: body.emails.map((email) => ({ email, sent: false, link: link() })), already: [] };
    }
    throw new Error(tr('En la demostración no se puede hacer este cambio.', 'This change isn’t available in the demo.'));
}
const link = () => `${location.origin}${location.pathname}#organization/demo`;

export async function demoTeamApi(method, path, body, items) {
    const [, , , , id, ...rest] = path.split('?')[0].split('/').map(decodeURIComponent);
    if (rest[0] === 'messages') return structuredClone(demoTalk(method, rest, body, id === STUDENT));
    if (method !== 'GET') return change(method, rest, body, id === STUDENT);
    if (id === STUDENT) { const mine = own(items); return { organization: { id, unread: demoUnread(true), ...shared('staff'), joinedAt: at(-20), track: [ownCourse('campo', dayIn(12), [2, 9]), ownCourse('sendero', dayIn(30), [16, 23])], courses: [mine, row('sendero', 0)], seasonOn: team.seasonOn, endsOn: null, manuals: manualsNow().filter((entry) => entry.published).map(({ readers, ...entry }) => ({ ...entry, read: ownManualReads.has(entry.id) })), requests: ownAsked, tasks: listFor('North cabin'), group: 'North cabin', crowd: { campo: { people: 7, finished: 5 }, sendero: { people: 5, finished: 2 } }, notices: team.notices.filter((notice) => !notice.group || notice.group === 'North cabin').map(({ people, ...notice }) => ({ ...said(notice), readAt: notice.id === 'demo-aviso' ? ownRead : at(0) })) } }; }
    if (id !== DIRECTOR) throw new Error(tr('En la demostración no hay invitaciones de verdad.', 'There are no real invitations in the demo.'));
    return structuredClone({ organization: { id, unread: demoUnread(false), ...shared('director'), joinedAt: at(-60), plan: 'professional', seats: 25, used: used(), endsAt: at(200), link: link(), courses: [], ...team, ...growthNow(), notices: team.notices.map(said), requests: askedFor(), tasks: listFor(), advice: adviceNow() } });
}
