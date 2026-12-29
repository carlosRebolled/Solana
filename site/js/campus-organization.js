// Las organizaciones en el campus. Quien dirige tiene su resumen, sus estudiantes, las calificaciones, las asignaciones, los certificados y su
// equipo; quien pertenece al equipo, su inicio y qué se ve de su cuenta. Aquí están los datos y las acciones; lo que se dibuja, en
// campus-direction.js, campus-training.js y campus-team-home.js. Con una invitación (#organizacion/<enlace>) muestra de quién es y permite entrar.
import { $, tr, esc } from './ui.js';
import { account, backend } from './data.js';
import { api as serverApi, refreshAccount } from './backend.js';
import { ask } from './ask.js';
import { addDays, count, day, holder } from './campus-kit.js';
import { schoolToday } from './course-sale.js';
import { addDates, datesChanged } from './campus-dates.js';
import { toCsv } from './csv.js';
import { saveFile } from './save-file.js';
import { working } from './feel.js';
import { PLANS } from './organization-plans.js';
import { assignForm, coursesCard, ownCourses, readAssign } from './campus-training.js';
import { demoTeamApi } from './demo-team.js';
import { directs, enterSpace, space, teams } from './campus-space.js';
import { certificatesFile, diplomasView, directorHome, gradesFile, gradesView, matching, standing, studentChips, studentRows, studentsOf, studentsView, studentView, writeShown } from './campus-direction.js';
import { teamDates, teamHome } from './campus-team-home.js';
import { openReminder } from './campus-remind.js';

let tools = null;
let shown = ''; // la organización o la invitación que está a la vista
let data = null; // { organization } o { invitation }
let failed = '';
let typed = ''; // correos a medio escribir: la sección se vuelve a dibujar al cambiar la cuenta
let assigning = null; // el curso que se está asignando: { course, everyone, people, dueOn }
const ALL = { text: '', state: '', course: '', sort: 'name', down: false };
const filter = { ...ALL }; // la búsqueda de «Estudiantes»
let gradesOf = ''; // el curso elegido en «Calificaciones»
let screen = 'organizacion'; // la sección abierta
let person = ''; // de quién es la página de estudiante
const links = new Map(); // correo → enlace recién creado, para copiarlo si el correo no salió

const mine = teams;
const api = (method, url, body) => (backend ? serverApi(method, url, body) : demoTeamApi(method, url, body, tools.items()));
const isMine = (id) => mine().some((row) => row.id === id);
const path = (rest = '') => `/api/me/organizations/${encodeURIComponent(shown)}${rest}`;

// Lo mismo antes de entrar y después: nadie se entera tarde de lo que ve su organización.
const whatTheySee = () => `<ul class="org-sees"><li>${tr('Ven tu nombre, tu correo y cuándo entraste al equipo.', 'They see your name, your email and when you joined the team.')}</li>
    <li>${tr('En los cursos que te asignen verán tu avance, tus notas, los temas por reforzar, las tareas que entregues y tu certificado.', 'In the courses they assign to you, they will see your progress, your grades, topics to review, the assignments you hand in and your certificate.')}</li>
    <li>${tr('No ven tus chats con Solara, tus apuntes ni los cursos que compres por tu cuenta.', 'They don’t see your chats with Solara, your personal notes or the courses you buy yourself.')}</li>
    <li>${tr('Tu cuenta y tus certificados son tuyos: si sales del equipo, los conservas.', 'Your account and certificates are yours: if you leave the team, you keep them.')}</li></ul>`;
const pageHead = (title, sub = '') => `<div class="campus-page-head"><h1 id="view-title">${title}</h1>${sub ? `<p class="campus-sub">${sub}</p>` : ''}</div>`;
const card = (id, title, hint, body) => `<section class="campus-box profile-card" aria-labelledby="${id}"><div class="profile-card-head"><h2 id="${id}" tabindex="-1">${title}</h2>${hint ? `<p class="profile-hint">${hint}</p>` : ''}</div>${body}</section>`;
const small = (attrs, text, about = '') => `<button class="btn btn-outline btn-small" type="button" ${attrs}>${text}${about ? `<span class="sr-only">: ${esc(about)}</span>` : ''}</button>`;
const roleName = (role) => (role === 'director' ? tr('Dirige', 'Director') : tr('Equipo', 'Staff'));

function invitationView({ name, role, open, full }) {
    const staff = role === 'staff';
    const title = tr(`${esc(name)} te invitó a su equipo`, `${esc(name)} invited you to their team`);
    const closed = !open ? tr('Esta invitación no se puede usar ahora porque el plan de la organización no está activo. Avísale a quien te invitó.', 'This invitation can’t be used right now because the organization’s plan isn’t active. Tell the person who invited you.')
        : full ? tr('Ya no quedan lugares en este equipo. Avísale a quien te invitó.', 'There are no seats left on this team. Tell the person who invited you.') : '';
    if (closed) return pageHead(title) + `<div class="campus-empty"><p role="status">${closed}</p></div>`;
    return pageHead(title, staff ? '' : tr('Vas a dirigir este equipo: podrás invitar a tu personal y ver quién ya entró.', 'You will manage this team: you can invite your staff and see who has joined.'))
        + `<form class="campus-box profile-card org-join" id="org-join" novalidate><div class="profile-card-head"><h2>${tr('Qué verá tu organización', 'What your organization will see')}</h2></div>${whatTheySee()}
        <label class="profile-check"><input type="checkbox" name="accept"> <span>${tr('Lo entiendo y quiero unirme al equipo.', 'I understand and want to join the team.')}</span></label>
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Unirme al equipo', 'Join the team')}</button><p class="profile-status" id="org-status" role="status"></p></div></form>`;
}

// El curso en la cuenta de la persona, si hoy lo puede abrir.
const itemOf = (id) => tools.items().find((item) => item.id === id);

function staffView({ name, directors, joinedAt, open, pausesAt, track, courses }) {
    return pageHead(esc(name), `${tr('En el equipo desde el', 'On the team since')} ${day(joinedAt)}`) + `<div class="uni-stack">${open ? '' : closedNote(pausesAt, false)}
        ${card('org-courses', tr('Cursos que te asignaron', 'Courses assigned to you'), '', ownCourses(track, courses, itemOf))}
        ${card('org-privacy', tr('Qué ve tu organización', 'What your organization sees'), '', whatTheySee())}
        ${card('org-directors', tr('Quién dirige el equipo', 'Who manages the team'), '', `<ul class="session-list">${directors.map((person) => `<li><span class="session-icon">${tools.icon('user')}</span><div><strong>${esc(person)}</strong></div></li>`).join('')}</ul><p>${small('data-org-leave', tr('Salir del equipo', 'Leave the team'))}</p>`)}</div>`;
}
// `until`: hasta cuándo se ven las clases después de terminar el plan.
const lessonsNote = (until) => (until && new Date(until) > new Date() ? tr(`Las clases asignadas se pueden ver hasta el ${day(until)}.`, `Assigned lessons can be watched until ${day(until)}.`) : tr('Las clases asignadas están en pausa. El avance y los certificados se conservan.', 'Assigned lessons are paused. Progress and certificates are kept.'));
const closedNote = (until, director) => `<p class="campus-box org-closed" role="status">${tr('El plan de esta organización no está activo.', 'This organization’s plan isn’t active.')} ${lessonsNote(until)} ${director ? tr('Mientras tanto no se puede invitar a nadie. Escríbenos por el chat para activarlo.', 'Nobody can be invited in the meantime. Write to us in the chat to activate it.') : tr('Pregúntale a quien dirige tu equipo.', 'Ask your team’s director.')}${director ? '' : '</p>'}`
    + (!director ? '' : ` <a href="#chat">${tr('Abrir el chat', 'Open the chat')}</a></p>`);

function memberRow(row) {
    const self = row.id === account.user?.id;
    const director = row.role === 'director';
    return `<li data-member="${esc(row.id)}"><span class="session-icon">${tools.icon('user')}</span><div><strong>${esc(row.name)}${self ? ` <span class="muted">(${tr('tú', 'you')})</span>` : ''}</strong>
        <small class="muted">${esc(row.email)} · ${roleName(row.role)}${director ? ` · ${row.seat ? tr('toma cursos', 'takes courses') : tr('no usa asiento', 'uses no seat')}` : ''} · ${tr('entró el', 'joined')} ${day(row.joinedAt)}</small></div>
        <span class="org-actions">${director ? small('data-org-seat', row.seat ? tr('No toma cursos', 'Takes no courses') : tr('También toma cursos', 'Takes courses too'), row.name) : ''}
        ${small('data-org-role', director ? tr('Quitar la dirección', 'Remove as director') : tr('Nombrar para dirigir', 'Make director'), row.name)}${row.seat ? `<a class="btn btn-outline btn-small" href="#estudiantes/${encodeURIComponent(row.id)}">${tr('Ver avance', 'See progress')}<span class="sr-only">: ${esc(row.name)}</span></a>` : ''}${self ? small('data-org-leave', tr('Salir', 'Leave')) : small('data-org-remove', tr('Sacar', 'Remove'), row.name)}</span></li>`;
}
function invitationRow(row) {
    const link = links.get(row.email);
    return `<li data-invitation="${esc(row.id)}"><span class="session-icon">${tools.icon('mail')}</span><div><strong>${esc(row.email)}</strong>
        <small class="muted">${roleName(row.role)} · ${row.expired ? tr('la invitación venció', 'invitation expired') : `${tr('invitada el', 'invited on')} ${day(row.createdAt)}`}${link ? ` · ${tr('no salió el correo: copia el enlace', 'the email didn’t go out: copy the link')}` : ''}</small></div>
        <span class="org-actions">${link ? small(`data-org-copy="${esc(link)}"`, tr('Copiar enlace', 'Copy link'), row.email) : ''}${small('data-org-again', tr('Invitar otra vez', 'Invite again'), row.email)}${small('data-org-cancel', tr('Cancelar', 'Cancel'), row.email)}</span></li>`;
}

const planFacts = ({ plan, seats, used, endsAt }) => [PLANS[plan] ? tr(PLANS[plan].es, PLANS[plan].en) : '', tr(`${used} de ${seats} asientos en uso`, `${used} of ${seats} seats in use`), endsAt ? `${tr('termina el', 'ends on')} ${day(endsAt)}` : ''].filter(Boolean).join(' · ');
function directorView({ name, plan, seats, used, endsAt, open, pausesAt, link, members, invitations }) {
    const free = Math.max(0, seats - used);
    const facts = planFacts({ plan, seats, used, endsAt });
    const inviteCard = card('org-invite-title', tr('Invita a tu equipo', 'Invite your team'), free ? count(free, 'asiento libre', 'asientos libres', 'seat available', 'seats available') : tr('No quedan asientos libres. Saca a quien ya no esté o escríbenos para ampliar tu plan.', 'There are no seats available. Remove anyone who has left, or write to us to extend your plan.'),
        `<div class="profile-field"><label for="org-link">${tr('Enlace para tu equipo', 'Link for your team')}</label><div class="org-link"><input id="org-link" type="text" readonly value="${esc(link)}"><button class="btn btn-primary" type="button" data-org-copy="${esc(link)}">${tr('Copiar enlace', 'Copy link')}</button></div>
            <p class="profile-hint">${tr('Mándalo por WhatsApp o correo. Quien lo abra puede entrar mientras haya asientos.', 'Send it by WhatsApp or email. Anyone who opens it can join while there are seats.')} <button class="campus-link-btn" type="button" data-org-renew>${tr('Cambiar el enlace', 'Change the link')}</button></p></div>
        <form id="org-invite" novalidate><div class="profile-field"><label for="org-emails">${tr('O invita por correo', 'Or invite by email')}</label><textarea id="org-emails" rows="3" autocapitalize="none" spellcheck="false" placeholder="${tr('Un correo por línea', 'One email per line')}" aria-describedby="org-status">${esc(typed)}</textarea></div>
            <label class="profile-check"><input type="checkbox" name="director"> <span>${tr('Estas personas también van a dirigir el equipo.', 'These people will also manage the team.')}</span></label>
            <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Invitar', 'Invite')}</button><p class="profile-status" id="org-status" role="status"></p></div></form>`);
    return pageHead(esc(name), facts) + `<div class="uni-stack">${open ? '' : closedNote(pausesAt, true)}${members.length > 1 || !open ? '' : inviteCard}
        ${card('org-team', `${tr('Tu equipo', 'Your team')} (${members.length})`, tr('Si alguien deja el campamento, sácalo: su asiento queda libre y esa persona conserva su cuenta y sus certificados.', 'When someone leaves the camp, remove them: their seat is free again and they keep their account and certificates.'), `<ul class="session-list org-list">${members.map(memberRow).join('')}</ul>`)}${members.length > 1 && open ? inviteCard : ''}
        ${invitations.length ? card('org-pending', tr('Invitaciones pendientes', 'Pending invitations'), '', `<ul class="session-list org-list">${invitations.map(invitationRow).join('')}</ul>`) : ''}</div>`;
}

// La cuenta de demostración no tiene nombre de persona.
const hello = () => { const [first] = backend ? holder().split(' ') : ['']; return first ? tr(`Hola, ${esc(first)}`, `Hi, ${esc(first)}`) : ''; };
// Las secciones de quien dirige. «Mi organización» (#organizacion) es su equipo: invitar, sacar y dar permisos.
const DIRECTOR_VIEWS = {
    inicio: (org) => (org.open ? '' : closedNote(org.pausesAt, true)) + directorHome(org, tools, planFacts(org), hello()),
    estudiantes(org) {
        if (!person) return pageHead(tr('Estudiantes', 'Students'), tr('Cómo va cada persona. Abre un nombre para ver sus cursos, notas y entregas.', 'How each person is doing. Open a name to see their courses, grades and submissions.')) + studentsView(org, filter, tools);
        return studentView(org, person, tools, filter);
    },
    calificaciones: (org) => pageHead(tr('Calificaciones', 'Grades'), tr('Las notas de los cursos que asignaste.', 'Grades for the courses you assigned.')) + gradesView(org, gradesOf, tools),
    asignaciones: ({ track, members }) => pageHead(tr('Asignaciones', 'Course assignments'), track.length ? tr('Asigna cada curso a todo el equipo o a unas personas, con fecha límite.', 'Assign each course to the whole team or to a few people, with a due date.') : '')
        + card('org-courses', tr('Cursos de tu ruta', 'Courses in your track'), '', assigning ? assignForm(assigning, track, members) : coursesCard(track, members)),
    diplomas: (org) => pageHead(tr('Certificados del equipo', 'Team certificates'), tr('Quién terminó cada curso, con su folio para comprobarlo.', 'Who finished each course, with a number to check it.')) + diplomasView(org, tools),
    organizacion: directorView
};
const STAFF_VIEWS = {
    inicio: (org) => (org.open ? '' : closedNote(org.pausesAt, false)) + teamHome(org, tools, itemOf),
    organizacion: staffView
};

function body() {
    if (failed) return pageHead(tr('Mi organización', 'My organization')) + `<div class="campus-empty"><p role="alert">${esc(failed)}</p>${small('data-org-retry', tr('Volver a intentarlo', 'Try again'))}</div>`;
    if (!shown) return pageHead(tr('Mi organización', 'My organization')) + `<div class="campus-empty is-row"><p>${tr('Tu cuenta no está en el equipo de ninguna organización.', 'Your account isn’t on any organization’s team.')}</p><a class="btn btn-primary btn-small" href="./organizaciones.html">${tr('Solara para organizaciones', 'Solara for organizations')}</a></div>`;
    if (!data) return pageHead(esc(mine().find((row) => row.id === shown)?.name ?? tr('Mi organización', 'My organization'))) + `<p class="muted" role="status">${tr('Consultando…', 'Checking…')}</p>`;
    if (data.invitation) return invitationView(data.invitation);
    const { organization } = data;
    const views = organization.role === 'director' ? DIRECTOR_VIEWS : STAFF_VIEWS;
    if (!views[screen]) return pageHead(tr('Mi organización', 'My organization')) + `<div class="campus-empty is-row"><p>${tr('Esta sección es de quien dirige la organización.', 'This section is for the organization’s directors.')}</p><a class="btn btn-primary btn-small" href="#inicio">${tr('Volver al inicio', 'Back to home')}</a></div>`;
    return views[screen](organization);
}
// Los datos nuevos vuelven a dibujar la sección: quien estaba buscando sigue en el campo, en el mismo punto.
const paint = () => {
    if (!$('org-body')) return;
    const search = document.activeElement?.id === 'dir-search' ? document.activeElement.selectionStart : null;
    $('org-body').innerHTML = body();
    if (search !== null && $('dir-search')) { $('dir-search').focus(); $('dir-search').setSelectionRange(search, search); }
};

// Las fechas límite de los cursos que tiene asignados quien mira, para su calendario. Se piden la primera vez que el calendario las busca.
const dates = new Map(); // organización → sus fechas; vacío mientras llegan
function keepDates(id, organization) {
    const next = teamDates(organization);
    if (JSON.stringify(dates.get(id) ?? []) === JSON.stringify(next)) { dates.set(id, next); return; }
    dates.set(id, next);
    datesChanged();
}
function readDates() {
    // En la demostración solo desde el campus del equipo: el personal no es de ninguna organización.
    const list = backend ? mine() : mine().filter((row) => row.id === space()?.id);
    for (const { id } of list) {
        if (dates.has(id)) continue;
        dates.set(id, []);
        api('GET', `/api/me/organizations/${encodeURIComponent(id)}`).then(({ organization }) => keepDates(id, organization)).catch(() => { /* se ven al abrir la organización */ });
    }
    return list.flatMap(({ id }) => dates.get(id));
}

let run = 0;
async function load() {
    const id = shown;
    const turn = ++run;
    try {
        const answer = await (isMine(id) ? api('GET', path()) : api('GET', `/api/organizations/invitations/${encodeURIComponent(id)}`));
        if (turn !== run) return;
        [data, failed] = [answer, ''];
        if (answer.organization) keepDates(id, answer.organization);
    } catch (error) {
        if (turn !== run) return;
        // Con lo que ya se veía no se borra la página: el aviso basta.
        if (data) tools.toast(esc(error.message), { tone: 'error' }); else failed = error.message;
    }
    paint();
}

// La sección abierta: sus datos son los de la organización del espacio, o los de una invitación.
function open(view, route) {
    const token = view === 'organizacion' && route.rest[0] || '';
    const next = token || space()?.id || '';
    if (next !== shown) {
        [shown, data, failed, typed, assigning, gradesOf] = [next, null, '', '', null, ''];
        Object.assign(filter, ALL);
    }
    if (view !== 'asignaciones') assigning = null;
    [screen, person] = [view, view === 'estudiantes' ? route.id ?? '' : ''];
    return `<div id="org-body">${body()}</div>`;
}
const section = (view, name) => ({ name, view: (items, route) => open(view, route), ready() { if (shown) load(); } });

export const ORGANIZATION = {
    organizacion: section('organizacion', () => (directs() ? tr('Equipo e invitaciones', 'Team and invitations') : tr('Mi organización', 'My organization'))),
    estudiantes: section('estudiantes', () => tr('Estudiantes', 'Students')),
    calificaciones: section('calificaciones', () => tr('Calificaciones', 'Grades')),
    asignaciones: section('asignaciones', () => tr('Asignaciones', 'Course assignments')),
    diplomas: section('diplomas', () => tr('Certificados del equipo', 'Team certificates'))
};
/** El inicio del espacio de una organización; el del campus personal es de campus.js. */
export const organizationHome = section('inicio', () => tr('Inicio', 'Home'));

// Una acción: el botón lo dice mientras tanto, y al terminar se vuelve a pedir el equipo. `focus`: adónde va el teclado, porque el
// botón que se tocó ya no existe.
async function act(button, words, work, done = '', focus = 'org-team') {
    const ready = working(button, words);
    try {
        await work();
        if (done) tools.toast(esc(done), { tone: 'done' });
        await load();
        $(focus)?.focus({ preventScroll: true });
    } catch (error) {
        tools.toast(esc(error.message), { tone: 'error' });
    } finally { ready(); }
}
const say = (text, where = 'org-status') => { if ($(where)) $(where).textContent = text; };

async function invite(emails, role) {
    const { invited, already } = await api('POST', path('/invitations'), { emails, role });
    for (const row of invited) if (row.sent) links.delete(row.email); else links.set(row.email, row.link);
    const unsent = invited.filter((row) => !row.sent).length;
    const parts = [invited.length - unsent && tr(`Invitaciones enviadas: ${invited.length - unsent}.`, `Invitations sent: ${invited.length - unsent}.`),
        unsent && tr(`Sin enviar por correo: ${unsent}. Copia su enlace en «Invitaciones pendientes».`, `Not sent by email: ${unsent}. Copy the link under “Pending invitations”.`),
        already.length && tr(`Ya están en el equipo: ${already.join(', ')}.`, `Already on the team: ${already.join(', ')}.`)];
    return parts.filter(Boolean).join(' ');
}

async function saveAssign(form, button) {
    const chosen = readAssign(form);
    const { course } = assigning;
    // Quitarle el curso a alguien se confirma: deja de ver sus clases.
    const losing = data.organization.members.filter((row) => row.seat && !chosen.everyone && !chosen.people.includes(row.id) && row.courses.some((item) => item.course === course));
    if (losing.length && !await ask({ title: tr('¿Quitar el curso?', 'Remove the course?'), text: tr(`${losing.map((row) => row.name).join(', ')}: ya no verá las clases de este curso. El avance y los certificados se conservan.`, `${losing.map((row) => row.name).join(', ')}: they will no longer see this course’s lessons. Progress and certificates are kept.`), options: [{ value: true, label: tr('Quitar el curso', 'Remove the course'), tone: 'danger' }] })) return;
    const ready = working(button, tr('Guardando…', 'Saving…'));
    try {
        const { people, added } = await api('PUT', path(`/courses/${encodeURIComponent(course)}`), { everyone: chosen.everyone, people: chosen.people, due_on: chosen.dueOn });
        assigning = null;
        tools.toast(people ? tr(`Asignado a ${people === 1 ? '1 persona' : `${people} personas`}.${added ? ' Ya tienen el aviso en su campus.' : ''}`, `Assigned to ${people === 1 ? '1 person' : `${people} people`}.${added ? ' They have a notification in their campus.' : ''}`) : chosen.everyone ? tr('Guardado. Lo recibirá cada persona que entre al equipo.', 'Saved. Everyone who joins the team will get it.') : tr('Guardado: nadie tiene este curso asignado.', 'Saved: nobody has this course assigned.'), { tone: 'done' });
        await load();
        $('org-courses')?.focus({ preventScroll: true });
        // Quien dirige también pudo asignárselo.
        await refreshAccount();
    } catch (error) { say(error.message, 'org-assign-status'); } finally { ready(); }
}

async function onSubmit(event) {
    const form = event.target.closest('#org-join, #org-invite, #org-assign');
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    if (button.getAttribute('aria-busy') === 'true') return;
    if (form.id === 'org-join') {
        if (!form.elements.accept.checked) { say(tr('Marca la casilla para unirte.', 'Tick the box to join.')); form.elements.accept.focus(); return; }
        const ready = working(button, tr('Uniéndote…', 'Joining…'));
        try {
            const { id } = await api('POST', '/api/me/organizations', { token: shown, accept: true });
            enterSpace(id);
            // La dirección cambia primero: con la invitación ya usada, volver a pedirla daría un error.
            history.replaceState(null, '', `#organizacion/${id}`);
            await refreshAccount();
            dispatchEvent(new HashChangeEvent('hashchange'));
            tools.toast(tr('Ya estás en el equipo.', 'You are on the team.'), { tone: 'done' });
        } catch (error) { say(error.message); } finally { ready(); }
        return;
    }
    if (form.id === 'org-assign') return saveAssign(form, button);
    const emails = $('org-emails').value.split(/[\s,;]+/).filter(Boolean);
    if (!emails.length) { say(tr('Escribe al menos un correo.', 'Enter at least one email address.')); $('org-emails').focus(); return; }
    const role = form.elements.director.checked ? 'director' : 'staff';
    const ready = working(button, tr('Invitando…', 'Inviting…'));
    try {
        const result = await invite(emails, role);
        typed = '';
        await load();
        say(result);
    } catch (error) { say(error.message); } finally { ready(); }
}

async function onClick(event) {
    const button = event.target.closest('#org-body button');
    if (!button || button.type === 'submit' || !data && !('orgRetry' in button.dataset)) return;
    const set = button.dataset;
    if ('orgRetry' in set) { failed = ''; paint(); await load(); return; }
    if ('orgCopy' in set) {
        try { await navigator.clipboard.writeText(set.orgCopy); tools.toast(tr('Enlace copiado.', 'Link copied.'), { tone: 'done' }); } catch { tools.toast(`${tr('Copia este enlace:', 'Copy this link:')} ${esc(set.orgCopy)}`, { tone: 'error' }); }
        return;
    }
    const { organization } = data;
    if ('orgAssign' in set) {
        const course = organization.track.find((row) => row.id === set.orgAssign);
        assigning = { course: course.id, everyone: course.everyone, people: organization.members.filter((row) => row.courses.some((item) => item.course === course.id)).map((row) => row.id), dueOn: course.dueOn };
        paint();
        $('org-assign').querySelector('input:checked')?.focus();
        return;
    }
    if ('orgBack' in set) {
        const { course } = assigning;
        assigning = null;
        paint();
        document.querySelector(`[data-org-assign="${CSS.escape(course)}"]`)?.focus();
        return;
    }
    if ('orgAll' in set) {
        for (const input of button.closest('.org-people').querySelectorAll('input')) input.checked = true;
        Object.assign(assigning, readAssign(button.form));
        return;
    }
    if ('dueIn' in set) {
        button.form.elements.due.value = addDays(schoolToday(), Number(set.dueIn)).toLocaleDateString('en-CA');
        Object.assign(assigning, readAssign(button.form));
        return;
    }
    if ('dirState' in set) { filter.state = set.dirState; paintStudents(); document.querySelector(`[data-dir-state="${filter.state}"]`)?.focus(); return; }
    if ('dirSort' in set) {
        // La primera vez, lo que más interesa arriba: la A, lo atrasado, lo más avanzado, la mejor nota, lo último.
        Object.assign(filter, { sort: set.dirSort, down: filter.sort === set.dirSort ? !filter.down : ['done', 'grade', 'last'].includes(set.dirSort) });
        paintStudents();
        document.querySelector(`[data-dir-sort="${filter.sort}"]`)?.focus();
        return;
    }
    if ('dirWrite' in set) {
        const students = studentsOf(organization.members);
        const people = set.dirWrite === 'late' ? students.filter((row) => standing(row) === 'late') : set.dirWrite === 'shown' ? matching(organization.members, filter) : students.filter((row) => row.id === set.dirWrite);
        if (people.length) openReminder(organization, people, tools);
        return;
    }
    if ('dirFile' in set) {
        const { names, rows } = set.dirFile === 'grades' ? gradesFile(organization, gradesOf) : certificatesFile(organization);
        saveFile(new Blob([toCsv(rows, names)], { type: 'text/csv;charset=utf-8' }), `solara-${set.dirFile === 'grades' ? tr('calificaciones', 'grades') : tr('certificados', 'certificates')}-${schoolToday()}.csv`);
        tools.toast(tr('Archivo descargado.', 'File downloaded.'), { tone: 'done' });
        return;
    }
    if ('orgRenew' in set) {
        if (await ask({ title: tr('¿Cambiar el enlace?', 'Change the link?'), text: tr('El enlace que ya compartiste deja de servir. Quienes ya entraron siguen en el equipo.', 'The link you already shared will stop working. People who have joined stay on the team.'), options: [{ value: true, label: tr('Cambiar el enlace', 'Change the link') }] })) await act(button, tr('Cambiando…', 'Changing…'), () => api('POST', path('/link')), tr('Enlace nuevo listo.', 'New link ready.'), 'org-invite-title');
        return;
    }
    if ('orgLeave' in set) {
        if (!await ask({ icon: 'leave', title: tr(`¿Salir de ${organization.name}?`, `Leave ${organization.name}?`), text: tr('Dejas de estar en su equipo. Conservas tu cuenta y tus certificados.', 'You will no longer be on the team. You keep your account and your certificates.'), options: [{ value: true, label: tr('Salir del equipo', 'Leave the team'), tone: 'danger' }] })) return;
        const ready = working(button, tr('Saliendo…', 'Leaving…'));
        try {
            await api('DELETE', path());
            enterSpace('personal');
            [shown, data] = ['', null];
            tools.toast(tr('Saliste del equipo.', 'You left the team.'), { tone: 'done' });
            location.hash = '#inicio';
            await refreshAccount();
        } catch (error) { tools.toast(esc(error.message), { tone: 'error' }); } finally { ready(); }
        return;
    }
    const pending = organization.invitations?.find((row) => row.id === button.closest('[data-invitation]')?.dataset.invitation);
    if (pending && 'orgCancel' in set) { await act(button, tr('Cancelando…', 'Canceling…'), () => api('DELETE', path(`/invitations/${encodeURIComponent(pending.id)}`)), tr('Invitación cancelada.', 'Invitation canceled.')); return; }
    if (pending && 'orgAgain' in set) { await act(button, tr('Invitando…', 'Inviting…'), async () => { tools.toast(esc(await invite([pending.email], pending.role)), { tone: 'done' }); }, '', 'org-pending'); return; }

    const member = organization.members?.find((row) => row.id === button.closest('[data-member]')?.dataset.member);
    if (!member) return;
    const url = path(`/members/${encodeURIComponent(member.id)}`);
    if ('orgSeat' in set) { await act(button, tr('Guardando…', 'Saving…'), () => api('PUT', url, { role: member.role, seat: !member.seat }), tr('Cambio guardado.', 'Change saved.')); return; }
    if ('orgRole' in set) {
        const director = member.role !== 'director';
        const text = director ? tr('Podrá invitar, sacar personas y ver a todo el equipo.', 'They will be able to invite and remove people and see the whole team.') : tr('Sigue en el equipo, pero ya no podrá administrarlo.', 'They stay on the team but can no longer manage it.');
        if (await ask({ title: director ? tr(`¿${member.name} también dirige el equipo?`, `Make ${member.name} a director?`) : tr(`¿Quitarle la dirección a ${member.name}?`, `Remove ${member.name} as director?`), text, options: [{ value: true, label: director ? tr('Nombrar para dirigir', 'Make director') : tr('Quitar la dirección', 'Remove as director') }] })) {
            await act(button, tr('Guardando…', 'Saving…'), async () => { await api('PUT', url, { role: director ? 'director' : 'staff', seat: director ? member.seat : true }); if (member.id === account.user?.id) await refreshAccount(); }, tr('Cambio guardado.', 'Change saved.'));
        }
        return;
    }
    if ('orgRemove' in set && await ask({ icon: 'leave', title: tr(`¿Sacar a ${member.name} del equipo?`, `Remove ${member.name} from the team?`), text: tr('Su asiento queda libre. Conserva su cuenta y sus certificados.', 'Their seat is free again. They keep their account and certificates.'), options: [{ value: true, label: tr('Sacar del equipo', 'Remove from the team'), tone: 'danger' }] })) {
        await act(button, tr('Sacando…', 'Removing…'), () => api('DELETE', url), tr(`${member.name} ya no está en el equipo.`, `${member.name} is no longer on the team.`));
    }
}

function paintStudents() {
    if (!data?.organization) return;
    const { members } = data.organization;
    $('dir-students').innerHTML = studentRows(members, filter, tools);
    $('dir-chips').innerHTML = studentChips(members, filter);
    $('dir-write-shown').innerHTML = writeShown(members, filter, tools);
}

export function setupOrganization(shared) {
    tools = shared;
    addDates('organizations', readDates);
    document.addEventListener('submit', onSubmit);
    // Un número del resumen abre «Estudiantes» con ese estado elegido.
    document.addEventListener('click', (event) => { const show = event.target.closest('#org-body a[data-dir-show]'); if (show) Object.assign(filter, ALL, { state: show.dataset.dirShow }); }, true);
    document.addEventListener('click', onClick);
    document.addEventListener('input', (event) => {
        if (event.target.id === 'org-emails') typed = event.target.value;
        if (event.target.id === 'dir-search') { filter.text = event.target.value; paintStudents(); }
    });
    // Lo que se va marcando se guarda: si la sección se vuelve a dibujar, no se pierde.
    document.addEventListener('change', (event) => {
        if (event.target.id === 'dir-by') { filter.course = event.target.value; paintStudents(); }
        if (event.target.id === 'dir-course') { gradesOf = event.target.value; paint(); $('dir-course')?.focus(); }
        const form = event.target.closest('#org-assign');
        if (!form || !assigning) return;
        Object.assign(assigning, readAssign(form));
        form.querySelector('.org-people').hidden = assigning.everyone;
    });
}
