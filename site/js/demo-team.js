// Demostración: un campamento de ejemplo para ver el campus de dirección y el del equipo sin servidor. Los datos son inventados, viven en
// la memoria de la página y vuelven a empezar al recargarla. `demoTeamApi` responde lo mismo que /api/me/organizations.
import { tr } from './ui.js';

const DIRECTOR = 'demo-direccion';
const STUDENT = 'demo-equipo';
const NAME = 'Oak Camp';
const at = (days) => new Date(Date.now() + days * 864e5).toISOString();
const dayIn = (days) => at(days).slice(0, 10);

export const demoTeams = () => [{ id: DIRECTOR, name: NAME, role: 'director' }, { id: STUDENT, name: NAME, role: 'staff' }];

const TITLES = { campo: ['Fundamentos de trabajo de campo', 'Fieldwork fundamentals'], sendero: ['Lectura del paisaje', 'Reading the landscape'], biodiversidad: ['Observación de biodiversidad', 'Observing biodiversity'] };
const WORKS = { campo: [['Examen final', 'Final exam', 'quiz'], ['Bitácora de campo', 'Field logbook', 'field']], sendero: [['Examen final', 'Final exam', 'quiz']], biodiversidad: [['Examen final', 'Final exam', 'quiz'], ['Lista de especies', 'Species list', 'field']] };
const title = ([titleEs, titleEn]) => ({ titleEs, titleEn });
const courseOf = (id, everyone, dueOn) => ({ id, ...title(TITLES[id]), lessons: 2, everyone, dueOn });

// `grades`: una por tarea; null si falta entregarla.
function row(course, done, grades = [], { late = false, days = -3, topics = [], folio = null } = {}) {
    const known = grades.filter((grade) => grade !== null && grade !== undefined);
    return {
        course, done, lessons: 2, lastAt: done ? at(days) : null, assignedAt: at(-30), late, state: folio ? 'finished' : done ? 'started' : 'new',
        grade: known.length ? Math.round(known.reduce((sum, grade) => sum + grade, 0) / known.length) : null, topics: topics.map(title), folio, finishedAt: folio ? at(days) : null,
        works: WORKS[course].map((work, index) => ({ ...title(work), kind: work[2], status: grades[index] === undefined || grades[index] === null ? 'todo' : 'graded', grade: grades[index] ?? null, submittedAt: grades[index] ? at(days) : null }))
    };
}
const person = (id, name, joined, courses, extra = {}) => ({ id: `demo-${id}`, name, email: `${id}@example.com`, role: 'staff', seat: true, joinedAt: at(joined), courses, ...extra });

const team = {
    track: [courseOf('campo', true, dayIn(-2)), courseOf('sendero', false, dayIn(5)), courseOf('biodiversidad', false, null)],
    members: [
        person('direccion', 'Dana W.', -60, [], { role: 'director', seat: false }),
        person('maya', 'Maya R.', -40, [row('campo', 2, [94, 90], { days: -6, folio: 'SFS-DEMO-CAMP' }), row('sendero', 1, [], { days: -1 })]),
        person('theo', 'Theo L.', -38, [row('campo', 1, [], { late: true, days: -9 })]),
        person('ana', 'Ana V.', -20, [row('campo', 2, [72, 85], { days: -4, folio: 'SFS-DEMO-CAMP', topics: [['Notas de campo', 'Field notes']] }), row('sendero', 0)]),
        person('sam', 'Sam O.', -30, [row('campo', 2, [88, 96], { days: -8, folio: 'SFS-DEMO-CAMP' }), row('sendero', 2, [91], { days: -2, folio: 'SFS-DEMO-CAMP' })]),
        person('lena', 'Lena K.', -28, [row('campo', 2, [97, 92], { days: -5, folio: 'SFS-DEMO-CAMP' }), row('sendero', 1, [], { days: -1 })]),
        person('omar', 'Omar D.', -12, [row('campo', 2, [81, 78], { days: -3, folio: 'SFS-DEMO-CAMP' }), row('sendero', 2, [70], { days: -1, topics: [['Leer una cuenca', 'Reading a watershed']] })]),
        person('jo', 'Jo P.', -15, [row('campo', 0, [], { late: true })])
    ],
    invitations: []
};
const used = () => team.members.filter((member) => member.seat).length;
const shared = (role) => ({ name: NAME, role, open: true, pausesAt: null, directors: team.members.filter((member) => member.role === 'director').map((member) => member.name) });

// El avance de la cuenta de demostración es el de verdad: sale de las clases que marque en este navegador.
function own(items) {
    const item = items.find((entry) => entry.id === 'campo');
    const mine = row('campo', item?.completed ?? 0, [], { days: 0 });
    return { ...mine, lessons: item?.total ?? 2, state: item?.status === 'done' ? 'finished' : item?.completed ? 'started' : 'new' };
}

function change(method, [part, id], body) {
    const member = team.members.find((entry) => entry.id === id);
    if (part === 'courses') {
        const course = team.track.find((entry) => entry.id === id);
        Object.assign(course, { everyone: body.everyone, dueOn: body.due_on });
        let added = 0;
        for (const entry of team.members.filter((one) => one.seat)) {
            const has = entry.courses.some((one) => one.course === id);
            if (body.everyone || body.people.includes(entry.id)) { if (!has) { entry.courses.push(row(id, 0)); added += 1; } } else entry.courses = entry.courses.filter((one) => one.course !== id);
        }
        return { people: team.members.filter((entry) => entry.courses.some((one) => one.course === id)).length, added };
    }
    if (part === 'members' && member?.id === 'demo-direccion') throw new Error(tr('La organización necesita al menos una persona que la dirija.', 'The organization needs at least one director.'));
    if (part === 'members') { if (method === 'DELETE') team.members.splice(team.members.indexOf(member), 1); else Object.assign(member, body); return {}; }
    if (part === 'invitations' && method === 'DELETE') { team.invitations = team.invitations.filter((entry) => entry.id !== id); return {}; }
    if (part === 'invitations') {
        team.invitations = [...body.emails.map((email) => ({ id: `demo-${email}`, email, role: body.role, createdAt: at(0), expired: false })), ...team.invitations.filter((entry) => !body.emails.includes(entry.email))];
        return { invited: body.emails.map((email) => ({ email, sent: false, link: link() })), already: [] };
    }
    throw new Error(tr('En la demostración no se puede hacer este cambio.', 'This change isn’t available in the demo.'));
}
const link = () => `${location.origin}${location.pathname}#organizacion/demo`;

export async function demoTeamApi(method, path, body, items) {
    const [, , , , id, ...rest] = path.split('/').map(decodeURIComponent);
    if (method !== 'GET') return change(method, rest, body);
    if (id === STUDENT) { const mine = own(items); return { organization: { id, ...shared('staff'), joinedAt: at(-20), track: [courseOf('campo', true, dayIn(12)), courseOf('sendero', false, dayIn(30))], courses: [mine, row('sendero', 0)] } }; }
    if (id !== DIRECTOR) throw new Error(tr('En la demostración no hay invitaciones de verdad.', 'There are no real invitations in the demo.'));
    return structuredClone({ organization: { id, ...shared('director'), joinedAt: at(-60), plan: 'professional', seats: 25, used: used(), endsAt: at(200), link: link(), courses: [], ...team } });
}
