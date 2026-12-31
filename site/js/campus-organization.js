// Las organizaciones en el campus. Quien dirige tiene su resumen, sus estudiantes, las calificaciones, las asignaciones, los certificados y su
// equipo; quien pertenece al equipo, su inicio y qué se ve de su cuenta. Aquí están los datos y las acciones; lo que se dibuja, en
// campus-direction.js, campus-training.js y campus-team-home.js. Con una invitación (#organization/<enlace>) muestra de quién es y permite entrar.
import { $, tr, esc, endSession, onLanguage } from './ui.js';
import { account, backend } from './data.js';
import { api as serverApi, refreshAccount } from './backend.js';
import { ask } from './ask.js';
import { addDays, count, day, holder, making, pdfText } from './campus-kit.js';
import { schoolToday } from './course-sale.js';
import { addDates, datesChanged } from './campus-dates.js';
import { toCsv } from './csv.js';
import { saveFile } from './save-file.js';
import { working } from './feel.js';
import { PLANS } from './organization-plans.js';
import { assignForm, coursesCard, ownCourses, readAssign, windowSummary } from './campus-training.js';
import { demoTeamApi } from './demo-team.js';
import { windowProblem } from './course-window.js';
import { closedForTeam, directs, enterSpace, space, teams } from './campus-space.js';
import { certificatesFile, diplomasView, directorHome, gradesFile, gradesView, matching, standing, studentChips, studentRows, studentsOf, studentsView, studentView, teamCalendar, writeShown } from './campus-direction.js';
import { lessonPlan, teamDates, teamHome } from './campus-team-home.js';
import { changedDates, fillWeekly, findLesson, firstMonth, lessonEvents, lessonPicker, lessonTasks, monthOf, moveMonth, openLessonDate, scheduleView, teamCourses } from './campus-lesson-dates.js';
import { paintUnread } from './campus-team-talk.js';
import { adviceView } from './campus-advice.js';
import { openItem } from './campus-team-calendar.js';
import { NOTICE_IDEAS, chosenBar, memberNotices, noticesView, openAnswer, openCourse, openExtend, openGroup, openHelp, ownRequests } from './campus-team-life.js';
import { activityView, periodOf, reportFile, reportPaper, reportView, trainingRecord } from './campus-report.js';
import { addEntries } from './campus-planner.js';
import { problemText, tell } from './campus-planner-form.js';
import { downloadStatement } from './campus-papers.js';
import { openReminder } from './campus-remind.js';
import { dollars, planName as planTitle, receiptPaper } from './organization-papers.js';
import { GROWTH_FORMS, growthChange, growthClick, growthSubmit, manualsView, ownManuals, remindBox, nextSeasonBox, formerBox, skillsView, surveyBox, teamManuals } from './campus-growth.js';
import { canResend, guardianProblem, joinGuardian, noTeamView, permissionNote, permissionPill, readGuardian, waitingView } from './campus-permission.js';

let tools = null;
let shown = ''; // la organización o la invitación que está a la vista
let data = null; // { organization } o { invitation }
let failed = '';
let typed = ''; // correos a medio escribir: la sección se vuelve a dibujar al cambiar la cuenta
let assigning = null; // el curso que se está asignando: { course, everyone, people, dueOn }
const ALL = { text: '', state: '', course: '', group: '', sort: 'name', down: false };
const filter = { ...ALL }; // la búsqueda de «Estudiantes»
let gradesOf = ''; // el curso elegido en «Calificaciones»
const chosen = new Set(); // las personas marcadas en «Estudiantes»
const noDraft = () => ({ title: '', body: '', group: '' });
let draft = noDraft(); // el aviso a medio escribir
const opened = new Set(); // las tareas con sus personas a la vista
let question = { title: '', category: '', body: '' }; // la consulta a Solara a medio escribir
const replies = new Map(); // y lo que se escribe en cada consulta abierta
let askingAgain = false; // quien espera el permiso está corrigiendo a quién pedírselo
let season = false; // se está cambiando el inicio de temporada
let period = periodOf('30'); // entre qué días cuenta la actividad del informe: { value, from, to }
let screen = 'organizacion'; // la sección abierta
let person = ''; // de quién es la página de estudiante
let month = null; // el mes a la vista en el calendario del equipo: [año, mes]
const hiddenKinds = new Set(); // lo que la leyenda del calendario tiene apagado
const typedDates = new Map(); // clase → fecha escrita y sin guardar
const links = new Map(); // correo → enlace recién creado, para copiarlo si el correo no salió

const mine = teams;
const api = (method, url, body, options) => (backend ? serverApi(method, url, body, options) : demoTeamApi(method, url, body, tools.items()));
const isMine = (id) => mine().some((row) => row.id === id);
const path = (rest = '') => `/api/me/organizations/${encodeURIComponent(shown)}${rest}`;

// Lo mismo antes de entrar y después: nadie se entera tarde de lo que ve su organización.
const whatTheySee = () => `<ul class="org-sees"><li>${tr('Ven tu nombre, tu correo y cuándo entraste al equipo.', 'They see your name, your email and when you joined the team.')}</li>
    <li>${tr('En los cursos que te asignen verán tu avance, tus notas, los temas por reforzar, las tareas que entregues y tu certificado.', 'In the courses they assign to you, they will see your progress, your grades, topics to review, the assignments you hand in and your certificate.')}</li>
    <li>${tr('En las tareas que te pongan ven qué marcaste como listo.', 'On the tasks they give you they see what you ticked as ready.')}</li>
    <li>${tr('Si les pides ayuda desde tu campus, ven lo que escribiste.', 'If you ask them for help from your campus, they see what you wrote.')}</li>
    <li>${tr('Tu chat con quien dirige lo leen las personas que dirigen.', 'The directors can read your chat with them.')}</li>
    <li>${tr('Ven si marcaste «Enterado» en sus avisos. Si sales del equipo, conservan un registro de lo que hiciste en esos cursos hasta ese día.', 'They see whether you tapped “Got it” on their notices. If you leave the team, they keep a record of what you did in those courses up to that day.')}</li>
    <li>${tr('No ven tus chats con Solara, tus apuntes ni los cursos que compres por tu cuenta.', 'They don’t see your chats with Solara, your personal notes or the courses you buy yourself.')}</li>
    <li>${tr('Tu cuenta y tus certificados son tuyos: si sales del equipo, los conservas.', 'Your account and certificates are yours: if you leave the team, you keep them.')}</li></ul>`;
const pageHead = (title, sub = '') => `<div class="campus-page-head"><h1 id="view-title">${title}</h1>${sub ? `<p class="campus-sub">${sub}</p>` : ''}</div>`;
const card = (id, title, hint, body) => `<section class="campus-box profile-card" aria-labelledby="${id}"><div class="profile-card-head"><h2 id="${id}" tabindex="-1">${title}</h2>${hint ? `<p class="profile-hint">${hint}</p>` : ''}</div>${body}</section>`;
const small = (attrs, text, about = '') => `<button class="btn btn-outline btn-small" type="button" ${attrs}>${text}${about ? `<span class="sr-only">: ${esc(about)}</span>` : ''}</button>`;
const young = () => Boolean(account.user?.minor);
const roleName = (role) => (role === 'director' ? tr('Dirige', 'Director') : tr('Equipo', 'Staff'));

function invitationView({ name, role, open, full, minors }) {
    const staff = role === 'staff';
    const title = tr(`${esc(name)} te invitó a su equipo`, `${esc(name)} invited you to their team`);
    const closed = !open ? tr('Esta invitación no se puede usar ahora porque el plan de la organización no está activo. Avísale a quien te invitó.', 'This invitation can’t be used right now because the organization’s plan isn’t active. Tell the person who invited you.')
        : full ? tr('Ya no quedan lugares en este equipo. Avísale a quien te invitó.', 'There are no seats left on this team. Tell the person who invited you.')
        : young() && !staff ? tr('Para dirigir un equipo hay que tener 18 años o más.', 'You must be 18 or older to manage a team.')
        : young() && !minors ? tr('Tu organización todavía no recibe a menores de 18 años en Solara. Habla con quien te invitó.', 'Your organization doesn’t accept people under 18 on Solara yet. Talk to the person who invited you.') : '';
    if (closed) return pageHead(title) + `<div class="campus-empty"><p role="status">${closed}</p></div>`;
    return pageHead(title, staff ? '' : tr('Vas a dirigir este equipo: podrás invitar a tu personal y ver quién ya entró.', 'You will manage this team: you can invite your staff and see who has joined.'))
        + `<form class="campus-box profile-card org-join" id="org-join" novalidate><div class="profile-card-head"><h2>${tr('Qué verá tu organización', 'What your organization will see')}</h2></div>${whatTheySee()}
        ${young() ? joinGuardian() : ''}
        <label class="profile-check"><input type="checkbox" name="accept"> <span>${tr('Lo entiendo y quiero unirme al equipo.', 'I understand and want to join the team.')}</span></label>
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Unirme al equipo', 'Join the team')}</button><p class="profile-status" id="org-status" role="status"></p></div></form>`;
}

// El curso en la cuenta de la persona, si hoy lo puede abrir.
const itemOf = (id) => (closedForTeam(id) ? undefined : tools.items().find((item) => item.id === id));

function staffView(org) {
    const { name, directors, joinedAt, open, pausesAt, track, courses, crowd } = org;
    return pageHead(esc(name), `${tr('En el equipo desde el', 'On the team since')} ${day(joinedAt)}`) + `<div class="uni-stack">${open ? '' : closedNote(pausesAt, false)}${memberNotices(org)}${ownRequests(org)}
        ${card('org-courses', tr('Cursos que te asignaron', 'Courses assigned to you'), '', ownCourses(track, courses, itemOf, crowd))}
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
    return `<li data-member="${esc(row.id)}"><span class="session-icon">${tools.icon('user')}</span><div><strong>${esc(row.name)}${self ? ` <span class="muted">(${tr('tú', 'you')})</span>` : ''}</strong>${permissionPill(row.permission)}
        <small class="muted">${esc(row.email)} · ${roleName(row.role)}${director ? ` · ${row.seat ? tr('toma cursos', 'takes courses') : tr('no usa asiento', 'uses no seat')}` : ''} · ${tr('entró el', 'joined')} ${day(row.joinedAt)}${row.endsOn ? ` · ${tr('último día', 'last day')}: ${day(row.endsOn)}` : ''}</small></div>
        <span class="org-actions">${director ? small('data-org-seat', row.seat ? tr('No toma cursos', 'Takes no courses') : tr('También toma cursos', 'Takes courses too'), row.name) : ''}
        ${canResend(row.permission) ? small('data-org-consent', tr('Reenviar permiso', 'Resend permission'), row.name) : ''}${row.permission ? '' : small('data-org-role', director ? tr('Quitar la dirección', 'Remove as director') : tr('Nombrar para dirigir', 'Make director'), row.name)}${row.seat && !row.permission ? `<a class="btn btn-outline btn-small" href="#students/${encodeURIComponent(row.id)}">${tr('Ver avance', 'See progress')}<span class="sr-only">: ${esc(row.name)}</span></a>` : ''}${self ? small('data-org-leave', tr('Salir', 'Leave')) : small('data-org-remove', tr('Sacar', 'Remove'), row.name)}</span></li>`;
}
function invitationRow(row) {
    const link = links.get(row.email);
    return `<li data-invitation="${esc(row.id)}"><span class="session-icon">${tools.icon('mail')}</span><div><strong>${esc(row.email)}</strong>
        <small class="muted">${roleName(row.role)} · ${row.expired ? tr('la invitación venció', 'invitation expired') : `${tr('invitada el', 'invited on')} ${day(row.createdAt)}`}${link ? ` · ${tr('no salió el correo: copia el enlace', 'the email didn’t go out: copy the link')}` : ''}</small></div>
        <span class="org-actions">${link ? small(`data-org-copy="${esc(link)}"`, tr('Copiar enlace', 'Copy link'), row.email) : ''}${small('data-org-again', tr('Invitar otra vez', 'Invite again'), row.email)}${small('data-org-cancel', tr('Cancelar', 'Cancel'), row.email)}</span></li>`;
}

const planFacts = ({ plan, seats, used, endsAt }) => [PLANS[plan] ? tr(PLANS[plan].es, PLANS[plan].en) : '', tr(`${used} de ${seats} asientos en uso`, `${used} of ${seats} seats in use`), endsAt ? `${tr('termina el', 'ends on')} ${day(endsAt)}` : ''].filter(Boolean).join(' · ');
const EVERY = { quarter: () => tr('cada 3 meses', 'every 3 months'), year: () => tr('cada año', 'every year') };
// La suscripción con PayPal. Mientras no esté abierta no aparece: el plan se acuerda por el chat, como hasta ahora.
function subscriptionCard({ subscription, plan: now }) {
    const row = subscription?.current;
    if (row && ['active', 'failed'].includes(row.status)) return card('org-subscription', tr('Tu suscripción', 'Your subscription'), '', `<p><strong>${planTitle(row.plan)}</strong> · ${dollars(PLANS[row.plan][row.every])} ${EVERY[row.every]()}</p>
        <p${row.status === 'failed' ? ' role="alert"' : ''}>${row.status === 'failed' ? tr(`PayPal no pudo cobrar. Revisa tu forma de pago en PayPal antes del ${day(row.pausesOn)}: ese día se pausan las clases.`, `PayPal couldn’t charge you. Check your payment method in PayPal before ${day(row.pausesOn)}: lessons are paused that day.`) : tr(`Se renueva el ${day(row.nextOn)}.`, `Renews on ${day(row.nextOn)}.`)}</p><p>${small('data-org-unsubscribe', tr('Cancelar la suscripción', 'Cancel the subscription'))}</p>`);
    if (!subscription?.open) return '';
    const chosen = PLANS[now]?.quarter ? now : 'professional';
    return card('org-subscription', tr('Suscribirte con PayPal', 'Subscribe with PayPal'), `${row?.status === 'cancelled' && row.nextOn ? `${tr(`Cancelaste la suscripción. Tu plan sigue abierto hasta el ${day(row.nextOn)}.`, `You canceled the subscription. Your plan stays open until ${day(row.nextOn)}.`)} ` : ''}${tr('Se cobra por adelantado y se renueva sola; la puedes cancelar cuando quieras y sigue abierta hasta lo pagado.', 'It’s charged in advance and renews automatically; you can cancel any time and it stays open until the end of what you’ve paid.')}`,
        `${subscription.test ? `<p role="note">${tr('Prueba con PayPal Sandbox: no se cobra dinero real.', 'Test with PayPal Sandbox: no real money is charged.')}</p>` : ''}<form id="org-subscribe" novalidate><div class="profile-field"><label for="sub-plan">${tr('Plan', 'Plan')}</label><select id="sub-plan" name="plan">${Object.keys(PLANS).filter((id) => PLANS[id].quarter).map((id) => `<option value="${id}"${id === chosen ? ' selected' : ''}>${planTitle(id)} · ${tr(`${PLANS[id].seats} asientos`, `${PLANS[id].seats} seats`)} · ${dollars(PLANS[id].quarter)} ${EVERY.quarter()}, ${dollars(PLANS[id].year)} ${EVERY.year()}</option>`).join('')}</select></div>
        <div class="profile-field"><label for="sub-every">${tr('¿Cómo pagas?', 'How will you pay?')}</label><select id="sub-every" name="every"><option value="quarter">${tr('Por trimestre', 'By quarter')}</option><option value="year">${tr('Por año, y pagas menos', 'By year, for less')}</option></select></div>
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Continuar en PayPal', 'Continue to PayPal')}</button><p class="profile-status" id="org-subscribe-status" role="status"></p></div></form>`);
}
const paymentsCard = (payments = []) => (payments.length ? card('org-payments', tr('Pagos y recibos', 'Payments and receipts'), '', `<ul class="session-list org-list">${payments.map((row) => `<li><span class="session-icon">${tools.icon('download')}</span><div><strong>${dollars(row.cents)}</strong><small class="muted">${day(row.paidOn)} · ${tr('cubre del', 'covers')} ${day(row.from)} ${tr('al', 'to')} ${day(row.to)}</small></div><span class="org-actions">${small(`data-org-receipt="${esc(row.id)}"`, tr('Descargar recibo', 'Download receipt'), row.id)}</span></li>`).join('')}</ul>`) : '');
function directorView({ name, plan, seats, used, endsAt, open, pausesAt, link, members, invitations, payments, subscription }) {
    const free = Math.max(0, seats - used);
    const facts = planFacts({ plan, seats, used, endsAt });
    const inviteCard = card('org-invite-title', tr('Invita a tu equipo', 'Invite your team'), free ? count(free, 'asiento libre', 'asientos libres', 'seat available', 'seats available') : tr('No quedan asientos libres. Saca a quien ya no esté o escríbenos para ampliar tu plan.', 'There are no seats available. Remove anyone who has left, or write to us to extend your plan.'),
        `<div class="profile-field"><label for="org-link">${tr('Enlace para tu equipo', 'Link for your team')}</label><div class="org-link"><input id="org-link" type="text" readonly value="${esc(link)}"><button class="btn btn-primary" type="button" data-org-copy="${esc(link)}">${tr('Copiar enlace', 'Copy link')}</button></div>
            <p class="profile-hint">${tr('Mándalo por WhatsApp o correo. Quien lo abra puede entrar mientras haya asientos.', 'Send it by WhatsApp or email. Anyone who opens it can join while there are seats.')} <button class="campus-link-btn" type="button" data-org-renew>${tr('Cambiar el enlace', 'Change the link')}</button></p>
            <div class="org-poster"><button class="btn btn-outline btn-small" type="button" data-org-poster>${tools.icon('download')} ${tr('Descargar cartel con código QR', 'Download poster with QR code')}</button><p class="profile-hint">${tr('Para imprimirlo y pegarlo donde solo lo vea tu equipo: quien lo escanee puede entrar.', 'To print and put up where only your team will see it: anyone who scans it can join.')}</p></div></div>
        <form id="org-invite" novalidate><div class="profile-field"><label for="org-emails">${tr('O invita por correo', 'Or invite by email')}</label><textarea id="org-emails" rows="3" autocapitalize="none" spellcheck="false" placeholder="${tr('Un correo por línea', 'One email per line')}" aria-describedby="org-status">${esc(typed)}</textarea>
            <div class="org-list-file"><button class="btn btn-outline btn-small" type="button" data-org-list>${tools.icon('upload')} ${tr('Traer correos de un archivo', 'Get emails from a file')}</button><input id="org-list" type="file" accept=".csv,.txt,text/csv,text/plain" tabindex="-1" aria-label="${tr('Archivo con correos', 'File with emails')}" hidden><p class="profile-hint">${tr('Un archivo CSV o de texto. En Excel: Guardar como → CSV.', 'A CSV or text file. In Excel: Save as → CSV.')}</p></div></div>
            <label class="profile-check"><input type="checkbox" name="director"> <span>${tr('Estas personas también van a dirigir el equipo.', 'These people will also manage the team.')}</span></label>
            <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Invitar', 'Invite')}</button><p class="profile-status" id="org-status" role="status"></p></div></form>`);
    return pageHead(esc(name), facts) + `<div class="uni-stack">${open ? '' : closedNote(pausesAt, true)}${members.length > 1 || !open ? '' : inviteCard}
        ${card('org-team', `${tr('Tu equipo', 'Your team')} (${members.length})`, tr('Si alguien deja el campamento, sácalo: su asiento queda libre y esa persona conserva su cuenta y sus certificados.', 'When someone leaves the camp, remove them: their seat is free again and they keep their account and certificates.'), `<ul class="session-list org-list">${members.map(memberRow).join('')}</ul>`)}${members.length > 1 && open ? inviteCard : ''}
        ${invitations.length ? card('org-pending', tr('Invitaciones pendientes', 'Pending invitations'), '', `<ul class="session-list org-list">${invitations.map(invitationRow).join('')}</ul>`) : ''}${subscriptionCard({ subscription, plan })}${paymentsCard(payments)}</div>`;
}

// Lo que este navegador recuerda de quien dirige: su visita anterior y si ocultó los primeros pasos.
const saved = (key) => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } };
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* sin almacenamiento */ } };
const visits = new Map(); // organización → la visita anterior a esta
function lastVisit(id) {
    const key = `solara-director-visit:${id}`;
    if (!visits.has(id)) visits.set(id, saved(key));
    keep(key, new Date().toISOString());
    return visits.get(id);
}
/** Las personas del equipo que coinciden, para el buscador del campus. Solo con el equipo ya cargado y para quien dirige. */
export const findStudents = (has) => (!directs() || !data?.organization?.members ? [] : studentsOf(data.organization.members).filter((row) => has(row.name, row.email, row.group ?? '')).map((row) => ({ href: `#students/${encodeURIComponent(row.id)}`, title: row.name, meta: [row.email, row.group].filter(Boolean).join(' · ') })));

// La cuenta de demostración no tiene nombre de persona.
const hello = () => { const [first] = backend ? holder().split(' ') : ['']; return first ? tr(`Hola, ${esc(first)}`, `Hi, ${esc(first)}`) : ''; };
// Las secciones de quien dirige. «Mi organización» (#organization) es su equipo: invitar, sacar y dar permisos.
const DIRECTOR_VIEWS = {
    inicio: (org) => (org.open ? '' : closedNote(org.pausesAt, true)) + permissionNote(org.members) + (org.open ? surveyBox(org) : '') + directorHome(org, tools, { facts: planFacts(org), hello: hello(), season, since: lastVisit(org.id), guide: !saved(`solara-first-steps:${org.id}`) }),
    estudiantes(org) {
        if (!person) return pageHead(tr('Estudiantes', 'Students'), tr('Cómo va cada persona. Abre un nombre para ver sus cursos, notas y entregas.', 'How each person is doing. Open a name to see their courses, grades and submissions.')) + studentsView(org, filter, tools, chosen);
        return studentView(org, person, tools, filter);
    },
    calificaciones: (org) => pageHead(tr('Calificaciones', 'Grades'), tr('Las notas de los cursos que asignaste.', 'Grades for the courses you assigned.')) + gradesView(org, gradesOf, tools),
    asignaciones: ({ track, members, ...org }) => pageHead(tr('Asignaciones', 'Course assignments'), track.length ? tr('Asigna cada curso a todo el equipo o a unas personas, y elige cuándo abre y cuándo cierra.', 'Assign each course to the whole team or to a few people, and choose when it opens and closes.') : '')
        + card('org-courses', tr('Cursos de tu ruta', 'Courses in your track'), '', assigning ? assignForm(assigning, track, members) : coursesCard(track, members)) + (assigning || !track.length ? '' : remindBox(org)),
    fechas: (org) => pageHead(tr('Calendario del equipo', 'Team calendar'), tr('Clases, tareas, notas, eventos y llamadas de tu equipo. A cada persona le aparece lo suyo en su inicio y en su calendario.', 'Your team’s lessons, tasks, notes, events and calls. Each person sees theirs on their home page and calendar.')) + scheduleView(org, month ??= firstMonth(org), { typed: typedDates, hidden: hiddenKinds, opened }, tools) + nextSeasonBox(org),
    diplomas: (org) => pageHead(tr('Certificados del equipo', 'Team certificates'), tr('Quién terminó cada curso, con su folio para comprobarlo.', 'Who finished each course, with a number to check it.')) + diplomasView(org, tools),
    informe: (org) => pageHead(tr('Informe', 'Report'), tr('Quién va bien, quién necesita ayuda y qué conviene hacer.', 'Who is doing well, who needs help and what to do next.')) + reportView(org, period, tools),
    asesoria: (org) => pageHead(tr('Asesoría de Solara', 'Advice from Solara'), tr('Consultas sobre la plataforma, los cursos y tu programa de formación, con su plazo de respuesta.', 'Questions about the platform, the courses and your training program, with a reply date.')) + adviceView(org, question, replies, tools),
    avisos: (org) => pageHead(tr('Avisos al equipo', 'Team notices'), tr('Escribe a todo tu equipo o a un grupo y mira quién lo leyó.', 'Write to your whole team or a group and see who has read it.')) + (org.open ? '' : closedNote(org.pausesAt, true)) + noticesView(org, draft, tools),
    manuales: (org) => pageHead(tr('Manuales', 'Handbooks'), tr('Sube los manuales de tu campamento, elige cuándo se publican y mira quién los leyó.', 'Upload your camp’s handbooks, choose when they go live and see who has read them.')) + manualsView(org),
    competencias: (org) => pageHead(tr('Competencias e impacto', 'Skills and impact'), tr('Qué cubre cada persona, qué falta y un resumen para compartir.', 'What each person covers, what’s missing and a summary to share.')) + skillsView(org),
    organizacion: (org) => directorView(org) + formerBox(org)
};
const STAFF_VIEWS = {
    inicio: (org) => (org.open ? '' : closedNote(org.pausesAt, false)) + teamHome(org, tools, itemOf) + ownManuals(org),
    cursos: (org) => pageHead(tr('Mis cursos', 'My courses'), tr(`Los cursos que te asignó ${esc(org.name)}.`, `The courses ${esc(org.name)} assigned to you.`)) + (org.open ? '' : closedNote(org.pausesAt, false)) + teamCourses(org, itemOf),
    tareas: (org) => lessonTasks(org, itemOf),
    manuales: (org) => pageHead(tr('Manuales', 'Handbooks'), tr(`Los manuales que publicó quien dirige ${esc(org.name)}.`, `The handbooks published by the director of ${esc(org.name)}.`)) + teamManuals(org),
    organizacion: staffView
};

function body() {
    // En «Tareas» va arriba de los quizzes y trabajos, que tienen su propio título y su propia carga.
    if (screen === 'tareas' && !data) return failed ? `<div class="campus-empty"><p role="alert">${esc(failed)}</p>${small('data-org-retry', tr('Volver a intentarlo', 'Try again'))}</div>` : `<p class="muted" role="status">${tr('Consultando…', 'Checking…')}</p>`;
    if (failed) return pageHead(tr('Mi organización', 'My organization')) + `<div class="campus-empty"><p role="alert">${esc(failed)}</p>${small('data-org-retry', tr('Volver a intentarlo', 'Try again'))}</div>`;
    if (!shown) return pageHead(tr('Mi organización', 'My organization')) + `<div class="campus-empty is-row"><p>${tr('Tu cuenta no está en el equipo de ninguna organización.', 'Your account isn’t on any organization’s team.')}</p><a class="btn btn-primary btn-small" href="./organizations.html">${tr('Solara para organizaciones', 'Solara for organizations')}</a></div>`;
    if (!data) return pageHead(esc(mine().find((row) => row.id === shown)?.name ?? tr('Mi organización', 'My organization'))) + `<p class="muted" role="status">${tr('Consultando…', 'Checking…')}</p>`;
    if (data.invitation) return invitationView(data.invitation);
    const { organization } = data;
    if (organization.waiting) return waitingView(organization, askingAgain);
    const views = organization.role === 'director' ? DIRECTOR_VIEWS : STAFF_VIEWS;
    if (!views[screen]) return pageHead(tr('Mi organización', 'My organization')) + `<div class="campus-empty is-row"><p>${tr('Esta sección es de quien dirige la organización.', 'This section is for the organization’s directors.')}</p><a class="btn btn-primary btn-small" href="#home">${tr('Volver al inicio', 'Back to home')}</a></div>`;
    return views[screen](organization);
}
// Los datos nuevos vuelven a dibujar la sección: quien estaba buscando sigue en el campo, en el mismo punto.
let drawn = ''; // lo último que se dibujó
const paint = () => {
    if (!$('org-body')) return;
    drawn = body();
    const search = document.activeElement?.id === 'dir-search' ? document.activeElement.selectionStart : null;
    $('org-body').innerHTML = drawn;
    if (search !== null && $('dir-search')) { $('dir-search').focus(); $('dir-search').setSelectionRange(search, search); }
};

// Las fechas límite de los cursos que tiene asignados quien mira, para su calendario. Se piden la primera vez que el calendario las busca.
const dates = new Map(); // organización → sus datos; null mientras llegan
const asOf = new Map(); // cuándo se pidieron: quien dirige puede moverlas mientras el campus está abierto
const FRESH = 60_000;
function keepDates(id, organization) {
    if (id === space()?.id && organization.unread) paintUnread(organization.unread);
    asOf.set(id, Date.now());
    const before = JSON.stringify(eventsOf(dates.get(id), true));
    dates.set(id, organization);
    if (before !== JSON.stringify(eventsOf(organization, true))) datesChanged();
}
// Las de cada clase solo van en el campus del equipo (`inside`); el personal queda con las de los cursos.
const eventsOf = (organization, inside) => (!organization ? [] : [...teamDates(organization), ...(inside && organization.role === 'staff' ? lessonEvents(organization, itemOf) : [])]);
function readDates() {
    // En la demostración solo desde el campus del equipo: el personal no es de ninguna organización.
    if (account.user?.waiting) return []; // espera el permiso de su familia: todavía no tiene cursos
    const list = backend ? mine() : mine().filter((row) => row.id === space()?.id);
    for (const { id } of list) {
        if (Date.now() - (asOf.get(id) ?? 0) < FRESH) continue;
        asOf.set(id, Date.now());
        if (!dates.has(id)) dates.set(id, null);
        api('GET', `/api/me/organizations/${encodeURIComponent(id)}`).then(({ organization }) => keepDates(id, organization)).catch(() => { /* se ven al abrir la organización */ });
    }
    return list.flatMap(({ id }) => eventsOf(dates.get(id), id === space()?.id));
}

const asked = new Set(); // organizaciones por las que ya se preguntó a PayPal
let run = 0;
async function load() {
    const id = shown;
    const turn = ++run;
    try {
        const answer = await (isMine(id) ? api('GET', path()) : api('GET', `/api/organizations/invitations/${encodeURIComponent(id)}`));
        if (turn !== run) return;
        // De vuelta de PayPal: se pregunta una vez si ya se aprobó, sin esperar su aviso.
        if (backend && screen === 'organizacion' && answer.organization?.subscription?.current?.status === 'pending' && !asked.has(id)) {
            asked.add(id);
            const { status } = await api('PUT', path('/subscription')).catch(() => ({}));
            if (status && status !== 'pending') return load();
        }
        [data, failed] = [answer, ''];
        if (answer.organization?.track) keepDates(id, answer.organization);
    } catch (error) {
        if (turn !== run) return;
        // Con lo que ya se veía no se borra la página: el aviso basta.
        if (data) tools.toast(esc(error.message), { tone: 'error' }); else failed = error.message;
    }
    // Si nada cambió no se vuelve a dibujar: un clic que cae justo ahí se perdería.
    if (body() !== drawn) paint();
}

// La sección abierta: sus datos son los de la organización del espacio, o los de una invitación.
function open(view, route) {
    const token = view === 'organizacion' && route.rest[0] || '';
    const next = token || space()?.id || '';
    if (next !== shown) {
        [shown, data, failed, typed, assigning, gradesOf] = [next, null, '', '', null, ''];
        Object.assign(filter, ALL);
        chosen.clear();
        month = null;
        typedDates.clear();
        draft = noDraft();
        question = { title: '', category: '', body: '' };
        replies.clear();
    }
    if (view !== 'asignaciones') assigning = null;
    if (view !== 'fechas') typedDates.clear();
    if (view !== 'estudiantes') chosen.clear();
    season = askingAgain = false;
    [screen, person] = [view, view === 'estudiantes' ? route.id ?? '' : ''];
    drawn = body();
    return `<div id="org-body">${drawn}</div>`;
}
const section = (view, name) => ({ name, view: (items, route) => open(view, route), ready() { if (shown) load(); } });

export const ORGANIZATION = {
    organizacion: section('organizacion', () => (directs() ? tr('Equipo e invitaciones', 'Team and invitations') : tr('Mi organización', 'My organization'))),
    estudiantes: section('estudiantes', () => tr('Estudiantes', 'Students')),
    calificaciones: section('calificaciones', () => tr('Calificaciones', 'Grades')),
    asignaciones: section('asignaciones', () => tr('Asignaciones', 'Course assignments')),
    fechas: section('fechas', () => tr('Calendario del equipo', 'Team calendar')),
    informe: section('informe', () => tr('Informe', 'Report')),
    manuales: section('manuales', () => tr('Manuales', 'Handbooks')),
    competencias: section('competencias', () => tr('Competencias e impacto', 'Skills and impact')),
    asesoria: section('asesoria', () => tr('Asesoría de Solara', 'Advice from Solara')),
    avisos: section('avisos', () => tr('Avisos al equipo', 'Team notices')),
    diplomas: section('diplomas', () => tr('Certificados del equipo', 'Team certificates'))
};
/** Una cuenta que espera el permiso: la invitación que abrió o, si no, su equipo. Nada más del campus se abre todavía. */
export function waitingPage(route) {
    const token = route.view === 'organizacion' && route.rest[0] || '';
    if (!token && !mine().length) return `<div id="org-body">${noTeamView()}</div>`;
    return open('organizacion', { ...route, rest: [token || space()?.id || mine()[0].id] });
}
export const waitingReady = () => { if (shown) load(); };
/** El inicio del espacio de una organización; el del campus personal es de campus.js. */
export const organizationHome = section('inicio', () => tr('Inicio', 'Home'));
/** «Mis cursos» y las clases por ver de «Tareas», en el campus del equipo. */
export const organizationCourses = section('cursos', () => tr('Mis cursos', 'My courses'));
export const organizationLessons = section('tareas', () => tr('Tareas', 'Assignments'));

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

// Guarda el día de una o varias clases de un curso y deja el teclado donde estaba.
async function saveDates(course, dates, focus) {
    await api('PUT', path(`/courses/${encodeURIComponent(course.id)}/lessons`), { dates });
    for (const { lesson } of dates) typedDates.delete(lesson);
    tools.toast(tr('Fechas guardadas. Tu equipo ya las ve.', 'Dates saved. Your team can see them now.'), { tone: 'done' });
    await load();
    document.querySelector(focus)?.focus({ preventScroll: true });
}
const saveOne = (course, lesson, date) => { if (date) month = monthOf(date); return saveDates(course, [{ lesson: lesson.id, due_on: date }], `[data-plan-lesson="${CSS.escape(lesson.id)}"]`); };
// Algo del calendario que no es una clase. `id`: lo que se cambia; sin él, algo nuevo.
async function saveItem(id, body) {
    await api(id ? 'PUT' : 'POST', path(id ? `/tasks/${encodeURIComponent(id)}` : '/tasks'), body);
    if (body.due_on) month = monthOf(body.due_on);
    hiddenKinds.delete(body.kind);
    tools.toast(body.private ? tr('Guardado. Solo tú lo ves.', 'Saved. Only you can see it.') : tr('Guardado. Tu equipo ya lo ve.', 'Saved. Your team can see it now.'), { tone: 'done' });
    await load();
    $('plan-month')?.focus({ preventScroll: true });
}
const bodyOf = (item) => ({ kind: item.kind, title: item.title, due_on: item.dueOn, starts_at: item.startsAt, ends_at: item.endsAt, link: item.link, detail: item.detail, group: item.group ?? '', private: item.private, in_person: item.inPerson });
async function removeItem(id) {
    const item = data.organization.tasks.find((row) => row.id === id);
    if (!await ask({ title: tr(`¿Borrar «${item.title}»?`, `Delete “${item.title}”?`), text: item.private ? tr('Solo tú lo ves.', 'Only you can see it.') : item.kind === 'task' ? tr('Se borra para todo el equipo, junto con quién la marcó.', 'It is deleted for the whole team, along with who ticked it.') : tr('Se borra para todo el equipo.', 'It is deleted for the whole team.'), options: [{ value: true, label: tr('Borrar', 'Delete'), tone: 'danger' }] })) return;
    try { await api('DELETE', path(`/tasks/${encodeURIComponent(id)}`)); tools.toast(tr('Borrado.', 'Deleted.'), { tone: 'done' }); await load(); $('org-tasks')?.focus({ preventScroll: true }); } catch (error) { tools.toast(esc(error.message), { tone: 'error' }); }
}
async function savePlan(form, button) {
    const course = data.organization.track.find((row) => row.id === form.dataset.planForm);
    const status = form.querySelector('[role="status"]');
    if ([...form.querySelectorAll('[data-plan-date]')].some((input) => input.validity.badInput)) { status.textContent = tr('Hay una fecha a medio escribir.', 'One of the dates is incomplete.'); return; }
    const dates = changedDates(form, course);
    if (!dates.length) { status.textContent = tr('No hay cambios por guardar.', 'There are no changes to save.'); return; }
    const ready = working(button, tr('Guardando…', 'Saving…'));
    const first = dates.map((row) => row.due_on).filter(Boolean).sort()[0];
    if (first) month = monthOf(first);
    try { await saveDates(course, dates, `[data-plan-form="${CSS.escape(course.id)}"] [type="submit"]`); } catch (error) { status.textContent = error.message; } finally { ready(); }
}

const AT_ONCE = 20; // el servidor recibe hasta 20 correos por vez
async function invite(emails, role) {
    const [invited, already] = [[], []];
    for (let from = 0; from < emails.length; from += AT_ONCE) {
        const answer = await api('POST', path('/invitations'), { emails: emails.slice(from, from + AT_ONCE), role });
        invited.push(...answer.invited);
        already.push(...answer.already);
        // Si una tanda falla, en el formulario quedan solo los correos que no salieron.
        typed = emails.slice(from + AT_ONCE).join('\n');
        if ($('org-emails')) $('org-emails').value = typed;
    }
    for (const row of invited) if (row.sent) links.delete(row.email); else links.set(row.email, row.link);
    const unsent = invited.filter((row) => !row.sent).length;
    const parts = [invited.length - unsent && tr(`Invitaciones enviadas: ${invited.length - unsent}.`, `Invitations sent: ${invited.length - unsent}.`),
        unsent && tr(`Sin enviar por correo: ${unsent}. Copia su enlace en «Invitaciones pendientes».`, `Not sent by email: ${unsent}. Copy the link under “Pending invitations”.`),
        already.length && tr(`Ya están en el equipo: ${already.join(', ')}.`, `Already on the team: ${already.join(', ')}.`)];
    return parts.filter(Boolean).join(' ');
}

// Los correos de una lista guardada en la computadora. El archivo no se sube: se lee aquí y quedan en el formulario para revisarlos.
async function readList(file) {
    const found = [...new Set(((await file.text()).match(/[^\s,;:<>()"'[\]]+@[^\s,;:<>()"'[\]]+\.[a-z]{2,}/gi) ?? []).map((email) => email.toLowerCase()))];
    if (!found.length) { say(tr('No encontramos correos en ese archivo. Si es de Excel, guárdalo como CSV.', 'We found no email addresses in that file. If it’s from Excel, save it as CSV.')); return; }
    const members = new Set(data.organization.members.map((row) => row.email.toLowerCase()));
    const fresh = found.filter((email) => !members.has(email));
    const written = $('org-emails').value.split(/[\s,;]+/).filter(Boolean);
    typed = [...new Set([...written, ...fresh])].join('\n');
    $('org-emails').value = typed;
    const here = found.length - fresh.length;
    say(`${tr(`${count(fresh.length, 'correo listo', 'correos listos', '', '')} para invitar.`, `${count(fresh.length, '', '', 'email', 'emails')} ready to invite.`)}${here ? ` ${tr(`${here === 1 ? '1 ya está' : `${here} ya están`} en el equipo.`, `${here} already on the team.`)}` : ''} ${tr('Revísalos y toca «Invitar».', 'Check them and click “Invite”.')}`);
    $('org-emails').focus();
}

async function saveAssign(form, button) {
    const chosen = readAssign(form);
    const { course } = assigning;
    const problem = windowProblem(chosen);
    if (problem) { say(tr(...problem), 'org-assign-status'); $('org-due').focus(); return; }
    // Quitarle el curso a alguien se confirma: deja de ver sus clases.
    const losing = data.organization.members.filter((row) => row.seat && !chosen.everyone && !chosen.people.includes(row.id) && row.courses.some((item) => item.course === course));
    if (losing.length && !await ask({ title: tr('¿Quitar el curso?', 'Remove the course?'), text: tr(`${losing.map((row) => row.name).join(', ')}: ya no verá las clases de este curso. El avance y los certificados se conservan.`, `${losing.map((row) => row.name).join(', ')}: they will no longer see this course’s lessons. Progress and certificates are kept.`), options: [{ value: true, label: tr('Quitar el curso', 'Remove the course'), tone: 'danger' }] })) return;
    const ready = working(button, tr('Guardando…', 'Saving…'));
    try {
        const { people, added } = await api('PUT', path(`/courses/${encodeURIComponent(course)}`), { everyone: chosen.everyone, people: chosen.people, due_on: chosen.dueOn, opens_on: chosen.opensOn });
        assigning = null;
        tools.toast(people ? tr(`Asignado a ${people === 1 ? '1 persona' : `${people} personas`}.${added ? ' Ya tienen el aviso en su campus.' : ''}`, `Assigned to ${people === 1 ? '1 person' : `${people} people`}.${added ? ' They have a notification in their campus.' : ''}`) : chosen.everyone ? tr('Guardado. Lo recibirá cada persona que entre al equipo.', 'Saved. Everyone who joins the team will get it.') : tr('Guardado: nadie tiene este curso asignado.', 'Saved: nobody has this course assigned.'), { tone: 'done' });
        await load();
        $('org-courses')?.focus({ preventScroll: true });
        // Quien dirige también pudo asignárselo.
        await refreshAccount();
    } catch (error) { say(error.message, 'org-assign-status'); } finally { ready(); }
}

// ---------- La vida del equipo ----------

async function congratulate(button, person, course) {
    const ready = working(button, tr('Enviando…', 'Sending…'));
    try {
        const { sent } = await api('POST', path('/congrats'), { person, course });
        const name = esc(data.organization.members.find((row) => row.id === person)?.name ?? '');
        tools.toast(sent ? tr(`Felicitaste a ${name}: lo verá en su campus.`, `You congratulated ${name}: they’ll see it in their campus.`) : tr(`Ya habías felicitado a ${name} por este curso.`, `You had already congratulated ${name} for this course.`), { tone: 'done' });
    } catch (error) { tools.toast(esc(error.message), { tone: 'error' }); } finally { ready(); }
}
async function remind(button, people) {
    if (!people.length) return;
    const ready = working(button, tr('Enviando…', 'Sending…'));
    try {
        const { sent, already, done, closed = 0 } = await api('POST', path('/reminders'), { people: people.map((row) => row.id) });
        tools.toast([sent && tr(`Recordatorio enviado a ${count(sent, 'persona', 'personas', '', '')}: lo verá en su campus.`, `Reminder sent to ${count(sent, '', '', 'person', 'people')}: it’s in their campus.`).replace('personas: lo verá', 'personas: lo verán'),
            already && tr(`${count(already, 'persona ya lo recibió', 'personas ya lo recibieron', '', '')} hoy.`, `${count(already, '', '', 'person', 'people')} already got one today.`),
            done && tr(`${count(done, 'persona no tiene', 'personas no tienen', '', '')} nada pendiente.`, `${count(done, '', '', 'person has', 'people have')} nothing pending.`),
            closed && tr(`${count(closed, 'persona tiene', 'personas tienen', '', '')} sus cursos cerrados: dales más días o cambia las fechas.`, `${count(closed, '', '', 'person has', 'people have')} only closed courses: give them more time or change the dates.`)].filter(Boolean).join(' '), { tone: 'done' });
    } catch (error) { tools.toast(esc(error.message), { tone: 'error' }); } finally { ready(); }
}
const group = (people) => openGroup(data.organization, people, async (name) => {
    await api('PUT', path('/groups'), { group: name, people: people.map((row) => row.id) });
    chosen.clear();
    // Si el grupo del filtro se quedó sin nadie, la lista vuelve a mostrar a todos.
    if (filter.group && filter.group !== name) filter.group = '';
    tools.toast(name ? tr(`Listo: grupo «${esc(name)}».`, `Done: group “${esc(name)}”.`) : tr('Listo: sin grupo.', 'Done: no group.'), { tone: 'done' });
    await load();
});
// Abre «Asignaciones» con el curso elegido y esas personas ya marcadas, además de quienes ya lo tienen.
const giveCourse = (people) => openCourse(data.organization, people, (id) => {
    const { track, members } = data.organization;
    const course = track.find((row) => row.id === id);
    assigning = { course: id, everyone: course.everyone, dueOn: course.dueOn, opensOn: course.opensOn, people: [...new Set([...members.filter((row) => row.courses.some((item) => item.course === id)), ...people].map((row) => row.id))] };
    location.hash = '#assign';
});
async function saveCase(form, button) {
    const { title, category, body } = form.elements;
    const missing = !category.value ? [category, tr('Elige de qué es.', 'Choose what kind of question it is.')] : title.value.trim().length < 3 ? [title, tr('Escribe sobre qué es.', 'Write what it is about.')] : body.value.trim().length < 2 ? [body, tr('Escribe tu consulta.', 'Write your question.')] : null;
    if (missing) { say(missing[1], 'org-case-status'); missing[0].focus(); return; }
    const ready = working(button, tr('Enviando…', 'Sending…'));
    try {
        await api('POST', path('/cases'), { title: title.value, category: category.value, body: body.value });
        question = { title: '', category: '', body: '' };
        await load();
        say(tr('Enviada. Te avisamos en tu campus cuando respondamos.', 'Sent. We’ll let you know in your campus when we reply.'), 'org-case-status');
    } catch (error) { say(error.message, 'org-case-status'); } finally { ready(); }
}
async function writeCase(form, button) {
    const { case: id } = form.closest('[data-case]').dataset;
    const status = form.querySelector('[role="status"]');
    if (form.elements.body.value.trim().length < 2) { status.textContent = tr('Escribe tu mensaje.', 'Write your message.'); form.elements.body.focus(); return; }
    const ready = working(button, tr('Enviando…', 'Sending…'));
    try {
        await api('POST', path(`/cases/${encodeURIComponent(id)}/messages`), { body: form.elements.body.value });
        replies.delete(id);
        tools.toast(tr('Mensaje enviado a Solara.', 'Message sent to Solara.'), { tone: 'done' });
        await load();
        $('org-cases')?.focus({ preventScroll: true });
    } catch (error) { status.textContent = error.message; } finally { ready(); }
}

// Un documento en una consulta: se sube solo, sin escribir nada más.
async function sendCaseFile(input) {
    const [file] = input.files;
    if (!file) return;
    const { case: id } = input.closest('[data-case]').dataset;
    const ready = working(input.parentElement.querySelector('[data-case-file]'), tr('Subiendo…', 'Uploading…'));
    try {
        const url = path(`/cases/${encodeURIComponent(id)}/files?filename=${encodeURIComponent(file.name)}`);
        await api('POST', url, backend ? undefined : { name: file.name, size: file.size }, { raw: file });
        tools.toast(tr('Documento enviado a Solara.', 'Document sent to Solara.'), { tone: 'done' });
        await load();
    } catch (error) { tools.toast(esc(error.message), { tone: 'error' }); } finally { input.value = ''; ready(); }
}

async function saveNotice(form, button) {
    if (form.elements.title.value.trim().length < 3) { say(tr('Escribe un título de al menos 3 letras.', 'Enter a title of at least 3 letters.'), 'org-notice-status'); form.elements.title.focus(); return; }
    const ready = working(button, tr('Publicando…', 'Posting…'));
    try {
        const { people } = await api('POST', path('/notes'), { title: form.elements.title.value, body: form.elements.body.value, group: form.elements.group?.value ?? '' });
        draft = noDraft();
        tools.toast(people ? tr(`Aviso publicado para ${count(people, 'persona', 'personas', '', '')}.`, `Notice posted for ${count(people, '', '', 'person', 'people')}.`) : tr('Aviso publicado. Todavía no hay nadie en el equipo que lo reciba.', 'Notice posted. There is nobody on the team to receive it yet.'), { tone: 'done' });
        await load();
        $('org-notices')?.focus({ preventScroll: true });
    } catch (error) { say(error.message, 'org-notice-status'); } finally { ready(); }
}
async function saveSeason(form, button) {
    const ready = working(button, tr('Guardando…', 'Saving…'));
    try {
        await api('PUT', path('/season'), { season_on: form.elements.day.value || null });
        season = false;
        await load();
    } catch (error) { say(error.message, 'org-season-status'); } finally { ready(); }
}

async function saveGuardian(form, button) {
    const wrong = guardianProblem(form);
    if (wrong) { say(wrong[1]); wrong[0].focus(); return; }
    const ready = working(button, tr('Enviando…', 'Sending…'));
    try {
        const { sent } = await api('PUT', path('/consent'), readGuardian(form));
        askingAgain = false;
        tools.toast(permissionSent(sent), { tone: 'done' });
        await load();
    } catch (error) { say(error.message); } finally { ready(); }
}
const permissionSent = (sent) => (sent ? tr('Listo: le llega un correo nuevo. El enlace anterior ya no sirve.', 'Done: a new email is on its way. The previous link no longer works.') : tr('Listo. El correo no pudo salir; Solara le hará llegar el enlace.', 'Done. The email couldn’t go out; Solara will get them the link.'));

// Lo que campus-growth.js necesita para guardar. `done` puede ser el aviso o una función que lo arma con la respuesta.
const growthKit = {
    api, path, act, load: () => load(), paint: () => paint(), toast: (...rest) => tools.toast(...rest),
    async save(button, words, work, done, status) {
        const ready = working(button, words);
        try {
            const answer = await work();
            const text = typeof done === 'function' ? done(answer) : done;
            button.form.reset(); // lo escrito ya se guardó: la sección se dibuja de nuevo
            await load();
            paint();
            tools.toast(esc(text), { tone: 'done' });
        } catch (error) { say(error.message, status); } finally { ready(); }
    },
    async change(target, work, done = '') {
        target.disabled = true;
        try {
            const answer = await work();
            const text = typeof done === 'function' ? done(answer) : done;
            if (text) tools.toast(esc(text), { tone: 'done' });
        } catch (error) { tools.toast(esc(error.message), { tone: 'error' }); }
        await load();
        paint(); // también si falló: vuelve a lo guardado
    }
};
async function onSubmit(event) {
    const form = event.target.closest('#org-join, #org-guardian, #org-invite, #org-assign, #org-notice, #org-season, #org-case, [data-case-form], #org-subscribe, [data-plan-form], ' + GROWTH_FORMS);
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    if (button.getAttribute('aria-busy') === 'true') return;
    if (form.matches(GROWTH_FORMS)) return growthSubmit(form, button, data.organization, growthKit);
    if (form.id === 'org-subscribe') {
        const ready = working(button, tr('Abriendo PayPal…', 'Opening PayPal…'));
        try {
            const { approve } = await api('POST', path('/subscription'), { plan: form.elements.plan.value, every: form.elements.every.value });
            if (approve) location.href = approve; else await load(); // en la demostración no se sale a PayPal
        } catch (error) { say(error.message, 'org-subscribe-status'); } finally { ready(); }
        return;
    }
    if (form.id === 'org-guardian') return saveGuardian(form, button);
    if (form.id === 'org-join') {
        const wrong = young() && guardianProblem(form);
        if (wrong) { say(wrong[1]); wrong[0].focus(); return; }
        if (!form.elements.accept.checked) { say(tr('Marca la casilla para unirte.', 'Tick the box to join.')); form.elements.accept.focus(); return; }
        const ready = working(button, tr('Uniéndote…', 'Joining…'));
        try {
            const { id, waiting } = await api('POST', '/api/me/organizations', { token: shown, accept: true, ...(young() ? readGuardian(form) : {}) });
            enterSpace(id);
            // La dirección cambia primero: con la invitación ya usada, volver a pedirla daría un error.
            history.replaceState(null, '', `#organization/${id}`);
            await refreshAccount();
            dispatchEvent(new HashChangeEvent('hashchange'));
            if (!waiting) tools.toast(tr('Ya estás en el equipo.', 'You are on the team.'), { tone: 'done' });
        } catch (error) { say(error.message); } finally { ready(); }
        return;
    }
    if ('planForm' in form.dataset) return savePlan(form, button);
    if (form.id === 'org-assign') return saveAssign(form, button);
    if (form.id === 'org-notice') return saveNotice(form, button);
    if (form.id === 'org-case') return saveCase(form, button);
    if ('caseForm' in form.dataset) return writeCase(form, button);
    if (form.id === 'org-season') return saveSeason(form, button);
    const emails = $('org-emails').value.split(/[\s,;]+/).filter(Boolean);
    if (!emails.length) { say(tr('Escribe al menos un correo.', 'Enter at least one email address.')); $('org-emails').focus(); return; }
    const role = form.elements.director.checked ? 'director' : 'staff';
    const ready = working(button, tr('Invitando…', 'Inviting…'));
    try {
        const result = await invite(emails, role);
        typed = '';
        await load();
        say(result);
    } catch (error) {
        if (emails.length > AT_ONCE) await load(); // de una lista larga pudo salir una parte
        say(error.message);
    } finally { ready(); }
}

async function onClick(event) {
    const button = event.target.closest('#org-body button');
    if (button && 'orgSignout' in button.dataset) { if (await endSession()) location.href = './login.html'; return; }
    if (!button || button.type === 'submit' || !data && !('orgRetry' in button.dataset)) return;
    const set = button.dataset;
    if ('orgRetry' in set) { failed = ''; paint(); await load(); return; }
    if ('orgCopy' in set) {
        try { await navigator.clipboard.writeText(set.orgCopy); tools.toast(tr('Enlace copiado.', 'Link copied.'), { tone: 'done' }); } catch { tools.toast(`${tr('Copia este enlace:', 'Copy this link:')} ${esc(set.orgCopy)}`, { tone: 'error' }); }
        return;
    }
    const { organization } = data;
    if ('planMonth' in set) { month = Number(set.planMonth) ? moveMonth(month, Number(set.planMonth)) : monthOf(schoolToday()); paint(); document.querySelector(`[data-plan-month="${set.planMonth}"]`)?.focus(); return; }
    if ('planAdd' in set) {
        // Primero los cursos que alguien tiene asignados: son los que se están programando.
        const given = (course) => organization.members.some((member) => member.courses.some((row) => row.course === course.id));
        openItem(organization, { date: set.planAdd, lessons: lessonPicker([...organization.track].sort((a, b) => given(b) - given(a))), hint: tr('Le aparece a todo el que tenga el curso asignado.', 'Everyone with the course assigned will see it.') }, {
            save: (kind, body) => { if (kind !== 'lesson') return saveItem('', body); const { course, lesson } = findLesson(organization.track, body.lesson); hiddenKinds.delete('lesson'); return saveOne(course, lesson, body.date); }
        });
        return;
    }
    if ('planLesson' in set) { openLessonDate(organization.track, set.planLesson, saveOne); return; }
    if ('planItem' in set) { openItem(organization, { item: organization.tasks.find((row) => row.id === set.planItem) }, { save: (_, body) => saveItem(set.planItem, body), remove: removeItem }); return; }
    if ('planFilter' in set) { if (!hiddenKinds.delete(set.planFilter)) hiddenKinds.add(set.planFilter); paint(); document.querySelector(`[data-plan-filter="${set.planFilter}"]`)?.focus(); return; }
    if ('planWeekly' in set) { if (fillWeekly(button.form)) button.form.querySelector('[role="status"]').textContent = tr('Revisa las fechas y guarda.', 'Check the dates and save.'); return; }
    if ('askAgain' in set) { askingAgain = set.askAgain === 'open'; paint(); (askingAgain ? $('org-guardian_name') : document.querySelector('[data-ask-again]'))?.focus(); return; }
    if ('orgList' in set) { $('org-list').click(); return; }
    if ('orgPoster' in set) {
        const ready = working(button, tr('Preparando…', 'Preparing…'));
        try {
            const { posterPdf, posterText } = await import('./team-poster.js');
            const language = tr('es', 'en');
            saveFile(await posterPdf({ name: organization.name, link: organization.link, language }), `${posterText[language].file}.pdf`);
            tools.toast(tr('Cartel descargado en PDF.', 'Poster downloaded as a PDF.'), { tone: 'done' });
        } catch { tools.toast(tr('No pudimos preparar el cartel. Prueba otra vez.', 'We couldn’t prepare the poster. Try again.'), { tone: 'error' }); } finally { ready(); }
        return;
    }
    if ('orgAssign' in set) {
        const course = organization.track.find((row) => row.id === set.orgAssign);
        assigning = { course: course.id, everyone: course.everyone, people: organization.members.filter((row) => row.courses.some((item) => item.course === course.id)).map((row) => row.id), dueOn: course.dueOn, opensOn: course.opensOn };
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
    const seated = studentsOf(organization.members ?? []);
    if ('congrats' in set) { await congratulate(button, set.congrats, set.course); return; }
    if ('noticeIdea' in set) { const [title, text] = NOTICE_IDEAS[Number(set.noticeIdea)].slice(1).map((words) => tr(...words)); draft = { ...draft, title, body: text }; $('notice-title').value = title; $('notice-body').value = text; $('notice-title').focus(); return; }
    if ('remind' in set) { await remind(button, seated.filter((row) => (set.remind === 'late' ? standing(row) === 'late' : row.id === set.remind))); return; }
    if ('one' in set) { const one = seated.filter((row) => row.id === person); if (set.one === 'group') group(one); else giveCourse(one); return; }
    if ('many' in set) {
        const people = seated.filter((row) => chosen.has(row.id));
        if (set.many === 'remind') await remind(button, people);
        if (set.many === 'group') group(people);
        if (set.many === 'course') giveCourse(people);
        if (set.many === 'write') openReminder(organization, people, tools);
        if (set.many === 'none') { chosen.clear(); paintStudents(); $('dir-search').focus(); }
        return;
    }
    if ('season' in set) { season = set.season === 'open'; paint(); (season ? $('org-season-day') : document.querySelector('[data-season]'))?.focus(); return; }
    if ('startHide' in set) { keep(`solara-first-steps:${organization.id}`, '1'); paint(); $('dir-attention')?.focus({ preventScroll: true }); return; }
    if ('noticeRead' in set) {
        await act(button, tr('Guardando…', 'Saving…'), () => api('PUT', path(`/notes/${encodeURIComponent(button.closest('[data-notice]').dataset.notice)}/read`)), '', 'team-notices');
        return;
    }
    if ('help' in set) {
        openHelp(organization, set.help, async (asked) => {
            await api('POST', path('/requests'), asked);
            tools.toast(tr('Pedido enviado. La respuesta te llega aquí.', 'Request sent. The reply will reach you here.'), { tone: 'done' });
            await load();
        });
        return;
    }
    if (await growthClick(button, organization, growthKit)) return;
    if ('orgUnsubscribe' in set) {
        if (await ask({ title: tr('¿Cancelar la suscripción?', 'Cancel the subscription?'), text: tr('PayPal no vuelve a cobrar. Tu plan sigue abierto hasta la fecha ya pagada y después las clases quedan en pausa. El avance y los certificados se conservan.', 'PayPal won’t charge again. Your plan stays open until the date you’ve paid for, then lessons are paused. Progress and certificates are kept.'), options: [{ value: true, label: tr('Cancelar la suscripción', 'Cancel the subscription'), tone: 'danger' }] })) await act(button, tr('Cancelando…', 'Canceling…'), () => api('DELETE', path('/subscription')), tr('Suscripción cancelada.', 'Subscription canceled.'), 'org-subscription');
        return;
    }
    if ('orgReceipt' in set) { await making(button, pdfText(), () => downloadStatement(receiptPaper(organization.name, organization.payments.find((row) => row.id === set.orgReceipt)), `solara-${set.orgReceipt}.pdf`, tools.toast), tools.toast); return; }
    if ('caseFile' in set) { button.parentElement.querySelector('input[type="file"]').click(); return; }
    if ('caseDo' in set) {
        const id = button.closest('[data-case]').dataset.case;
        const [words, done] = { accept: [tr('Confirmando…', 'Confirming…'), tr('Trabajo confirmado. Seguimos por aquí.', 'Work confirmed. We’ll keep you posted here.')], decline: [tr('Guardando…', 'Saving…'), tr('Listo: no empieza ningún trabajo.', 'Done: no work will start.')], close: [tr('Cerrando…', 'Closing…'), tr('Consulta cerrada.', 'Question closed.')] }[set.caseDo];
        await act(button, words, () => api('PUT', path(`/cases/${encodeURIComponent(id)}`), { action: set.caseDo }), done, 'org-cases');
        return;
    }
    if ('taskDelete' in set) { await removeItem(button.closest('[data-task]').dataset.task); return; }
    if ('teamDates' in set) { saveFile(new Blob([teamCalendar(data.organization)], { type: 'text/calendar;charset=utf-8' }), 'solara-fechas.ics'); return; }
    if ('extend' in set) {
        const member = organization.members.find((row) => row.id === decodeURIComponent(location.hash.split('/')[1] ?? ''));
        openExtend(organization, member, member.courses.find((row) => row.course === set.extend), async (due) => {
            await api('PUT', path(`/courses/${encodeURIComponent(set.extend)}/due`), { person: member.id, due_on: due });
            tools.toast(due ? tr(`Nueva fecha: ${day(due)}.`, `New due date: ${day(due)}.`) : tr('Volvió a la fecha del equipo.', 'Back to the team’s date.'), { tone: 'done' });
            await load();
            $('dir-student-courses')?.focus({ preventScroll: true });
        });
        return;
    }
    if ('answer' in set) {
        const request = organization.requests.find((row) => row.id === button.closest('[data-request]').dataset.request);
        openAnswer(request, async (reply) => {
            await api('PUT', path(`/requests/${encodeURIComponent(request.id)}`), { reply });
            tools.toast(tr('Respuesta enviada.', 'Reply sent.'), { tone: 'done' });
            await load();
        });
        return;
    }
    if ('noticeDelete' in set) {
        const { notice: id } = button.closest('[data-notice]').dataset;
        if (await ask({ title: tr('¿Borrar el aviso?', 'Delete the notice?'), text: tr('Deja de verse en el campus de tu equipo, junto con quién lo leyó.', 'It disappears from your team’s campus, along with who read it.'), options: [{ value: true, label: tr('Borrar aviso', 'Delete notice'), tone: 'danger' }] })) await act(button, tr('Borrando…', 'Deleting…'), () => api('DELETE', path(`/notes/${encodeURIComponent(id)}`)), tr('Aviso borrado.', 'Notice deleted.'), 'org-notices');
        return;
    }
    if ('record' in set || set.report === 'pdf') {
        const own = 'record' in set;
        await making(button, pdfText(), () => downloadStatement(own ? trainingRecord(organization, holder()) : reportPaper(organization, period), `solara-${own ? tr('registro', 'record') : tr('informe', 'report')}-${schoolToday()}.pdf`, tools.toast), tools.toast);
        return;
    }
    if ('plan' in set) {
        const problem = addEntries(lessonPlan(organization.courses.find((row) => row.course === set.plan), organization.track.find((row) => row.id === set.plan), itemOf(set.plan)));
        if (problem) tools.toast(problemText(problem), { tone: 'error' }); else tell(tr('Tus clases están en tu calendario.', 'Your lessons are in your calendar.'));
        paint();
        return;
    }
    if ('orgGroup' in set) {
        for (const input of button.closest('.org-people').querySelectorAll('input')) if (input.dataset.group === set.orgGroup) input.checked = true;
        Object.assign(assigning, readAssign(button.form));
        return;
    }
    if ('orgAll' in set) {
        for (const input of button.closest('.org-people').querySelectorAll('input')) input.checked = true;
        Object.assign(assigning, readAssign(button.form));
        return;
    }
    if ('dueIn' in set) {
        button.form.elements[set.dueFor].value = addDays(schoolToday(), Number(set.dueIn)).toLocaleDateString('en-CA');
        Object.assign(assigning, readAssign(button.form));
        $('org-window').innerHTML = windowSummary(assigning);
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
    if ('dirFile' in set || set.report === 'csv') {
        const { names, rows } = set.report ? reportFile(organization) : set.dirFile === 'grades' ? gradesFile(organization, gradesOf) : certificatesFile(organization);
        saveFile(new Blob([toCsv(rows, names)], { type: 'text/csv;charset=utf-8' }), `solara-${set.report ? tr('informe', 'report') : set.dirFile === 'grades' ? tr('calificaciones', 'grades') : tr('certificados', 'certificates')}-${schoolToday()}.csv`);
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
            location.hash = '#home';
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
    if ('orgConsent' in set) { await act(button, tr('Enviando…', 'Sending…'), async () => { tools.toast(permissionSent((await api('POST', `${url}/consent`)).sent), { tone: 'done' }); }); return; }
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
    $('dir-students').innerHTML = studentRows(members, filter, tools, chosen);
    $('dir-chosen').innerHTML = chosenBar(chosen.size, tools);
    $('dir-chips').innerHTML = studentChips(members, filter);
    $('dir-write-shown').innerHTML = writeShown(members, filter, tools);
}

// El período del informe: uno de la lista, o las fechas que elige quien dirige. Si una pasa a la otra, quedan iguales.
function changePeriod(field) {
    const side = field.id.slice('report-'.length);
    if (side === 'period') period = field.value === 'custom' ? { ...period, value: 'custom' } : periodOf(field.value);
    else {
        if (field.value && field.value < '2000') return; // el año a medio escribir
        const other = side === 'from' ? 'to' : 'from';
        period = { ...period, value: 'custom', [side]: field.value };
        if (period.from && period.to && period.from > period.to) period[other] = field.value;
    }
    $('report-period').value = period.value;
    for (const key of ['from', 'to']) if ($(`report-${key}`).value !== period[key]) $(`report-${key}`).value = period[key];
    $('report-activity').innerHTML = activityView(data.organization, period, tools);
}

export function setupOrganization(shared) {
    tools = shared;
    addDates('organizations', readDates);
    // Lo que cambia en el calendario (también al deshacer) cambia lo que dice el inicio del equipo.
    addEventListener('solara:planner', () => { if (screen === 'inicio' && data?.organization?.role === 'staff') paint(); });
    onLanguage(() => asOf.clear()); // los textos de ejemplo vienen en el idioma en que se pidieron
    document.addEventListener('submit', onSubmit);
    // Un número del resumen abre «Estudiantes» con ese estado elegido.
    document.addEventListener('click', (event) => { const show = event.target.closest('#org-body a[data-dir-show]'); if (show) Object.assign(filter, ALL, { state: show.dataset.dirShow }); }, true);
    document.addEventListener('click', onClick);
    // Abrir o cerrar la lista de personas de una cosa se recuerda: marcar a una vuelve a dibujar la sección.
    document.addEventListener('toggle', (event) => { if (event.target.matches?.('[data-task-people]')) opened[event.target.open ? 'add' : 'delete'](event.target.closest('[data-task]').dataset.task); }, true);
    document.addEventListener('input', (event) => {
        if ('planDate' in event.target.dataset) typedDates.set(event.target.dataset.planDate, event.target.value);
        if (event.target.id === 'org-emails') typed = event.target.value;
        const asking = event.target.closest('#org-case');
        if (asking) question = { title: asking.elements.title.value, category: asking.elements.category.value, body: asking.elements.body.value };
        if (event.target.closest('[data-case-form]')) replies.set(event.target.closest('[data-case]').dataset.case, event.target.value);
        const notice = event.target.closest('#org-notice');
        if (notice) draft = { title: notice.elements.title.value, body: notice.elements.body.value, group: notice.elements.group?.value ?? '' };
        if (event.target.id === 'dir-search') { filter.text = event.target.value; paintStudents(); }
    });
    // Lo que está en el calendario se puede arrastrar a otro día; con el teclado se toca y se elige la fecha.
    let dragged = '';
    const dropDay = (event) => (dragged ? event.target.closest?.('[data-plan-day]') : null);
    const mark = (cell) => { for (const node of document.querySelectorAll('[data-plan-day][data-over]')) if (node !== cell) delete node.dataset.over; if (cell) cell.dataset.over = ''; };
    document.addEventListener('dragstart', (event) => { dragged = event.target.dataset?.planLesson ?? event.target.dataset?.planItem ?? ''; if (dragged) event.dataTransfer.setData('text/plain', event.target.textContent); });
    document.addEventListener('dragover', (event) => { const cell = dropDay(event); if (!dragged) return; mark(cell); if (cell) event.preventDefault(); });
    document.addEventListener('dragend', () => { dragged = ''; mark(null); });
    document.addEventListener('drop', (event) => {
        const cell = dropDay(event);
        if (!cell) return;
        const date = cell.dataset.planDay;
        const item = data.organization.tasks.find((row) => row.id === dragged);
        if (item) { event.preventDefault(); if (item.dueOn !== date) saveItem(item.id, { ...bodyOf(item), due_on: date }).catch((error) => tools.toast(esc(error.message), { tone: 'error' })); return; }
        const found = findLesson(data.organization.track, dragged);
        if (!found) return;
        event.preventDefault();
        if (found.lesson.dueOn !== date) saveOne(found.course, found.lesson, date).catch((error) => tools.toast(esc(error.message), { tone: 'error' }));
    });
    // Lo que se va marcando se guarda: si la sección se vuelve a dibujar, no se pierde.
    document.addEventListener('change', (event) => {
        if (event.target.closest('#org-body') && data?.organization && growthChange(event.target, data.organization, growthKit)) return;
        if ('caseUpload' in event.target.dataset) { sendCaseFile(event.target); return; }
        if ('taskSeen' in event.target.dataset) {
            const { target } = event;
            const { task: id } = target.closest('[data-task]').dataset;
            const row = data.organization.tasks.find((entry) => entry.id === id).people.find((entry) => entry.id === target.dataset.taskSeen);
            const before = row.doneAt;
            const show = (doneAt) => { row.doneAt = doneAt; opened.add(id); paint(); document.querySelector(`[data-task="${CSS.escape(id)}"] [data-task-seen="${CSS.escape(row.id)}"]`)?.focus(); };
            show(target.checked ? new Date().toISOString() : null);
            api('PUT', path(`/tasks/${encodeURIComponent(id)}/people/${encodeURIComponent(row.id)}`), { done: Boolean(row.doneAt) }).catch((error) => { show(before); tools.toast(esc(error.message), { tone: 'error' }); });
            return;
        }
        if ('taskMark' in event.target.dataset) {
            const { target } = event;
            const own = data.organization.tasks.find((row) => row.id === target.dataset.taskMark);
            const done = target.checked;
            const show = (doneAt) => { if (own.people) own.people[0].doneAt = doneAt; else own.doneAt = doneAt; }; // lo privado de quien dirige lleva su marca en `people`
            show(done ? new Date().toISOString() : null); // se ve al momento; si el servidor falla, vuelve atrás
            paint();
            document.querySelector(`[data-task-mark="${CSS.escape(own.id)}"]`)?.focus();
            api('PUT', path(`/tasks/${encodeURIComponent(own.id)}/done`), { done }).catch((error) => { show(done ? null : new Date().toISOString()); paint(); tools.toast(esc(error.message), { tone: 'error' }); });
            return;
        }
        if (event.target.id === 'org-list') { const [file] = event.target.files; event.target.value = ''; if (file) readList(file); }
        if (event.target.id === 'dir-by') { filter.course = event.target.value; paintStudents(); }
        if (event.target.id === 'dir-group') { filter.group = event.target.value; paintStudents(); }
        if (['report-period', 'report-from', 'report-to'].includes(event.target.id)) changePeriod(event.target);
        const { mark } = event.target.dataset;
        if (mark || 'markAll' in event.target.dataset) {
            const list = mark ? [mark] : matching(data.organization.members, filter).map((row) => row.id);
            for (const id of list) if (event.target.checked) chosen.add(id); else chosen.delete(id);
            paintStudents();
            document.querySelector(mark ? `[data-mark="${CSS.escape(mark)}"]` : '[data-mark-all]').focus();
        }
        if (event.target.id === 'dir-course') { gradesOf = event.target.value; paint(); $('dir-course')?.focus(); }
        const form = event.target.closest('#org-assign');
        if (!form || !assigning) return;
        Object.assign(assigning, readAssign(form));
        form.querySelector('.org-people').hidden = assigning.everyone;
        $('org-window').innerHTML = windowSummary(assigning);
    });
}
