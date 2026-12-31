// La vida de un equipo en el campus: el inicio de temporada, los avisos con «Enterado» y los grupos. Son funciones que devuelven HTML con
// el texto escapado; los datos y los clics los maneja campus-organization.js.
import { tr, esc } from './ui.js';
import { addDays, count, day } from './campus-kit.js';
import { box, daysTo, more, none } from './campus-team-kit.js';

export const groupsOf = (members) => [...new Set(members.map((row) => row.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));
const lines = (text) => esc(text).replace(/\n/g, '<br>');
const groupTag = (group) => (group ? `<span class="team-group">${esc(group)}</span>` : '');

// ---------- Inicio de temporada ----------

/** Cuánto falta para que empiece la temporada; vacío si no hay fecha o ya pasó hace más de un mes. */
export function seasonText(seasonOn) {
    if (!seasonOn) return '';
    const days = daysTo(seasonOn);
    if (days < -30) return '';
    return days > 1 ? tr(`La temporada empieza en ${days} días`, `The season starts in ${days} days`) : days === 1 ? tr('La temporada empieza mañana', 'The season starts tomorrow')
        : days === 0 ? tr('La temporada empieza hoy', 'The season starts today') : tr(`La temporada empezó el ${day(seasonOn)}`, `The season started on ${day(seasonOn)}`);
}

/** En el resumen de quien dirige: la fecha, cuántas personas terminaron todo lo asignado y el cambio de fecha en el mismo lugar. */
export function seasonStrip({ seasonOn }, { finished, total }, editing, tools) {
    if (editing) return `<form class="dir-season" id="org-season" novalidate><label for="org-season-day">${tr('¿Cuándo empieza la temporada?', 'When does the season start?')}</label><input id="org-season-day" name="day" type="date" value="${esc(seasonOn ?? '')}">
        <button class="btn btn-primary btn-small" type="submit">${tr('Guardar', 'Save')}</button><button class="btn btn-outline btn-small" type="button" data-season="close">${tr('Volver', 'Go back')}</button><p class="profile-status" id="org-season-status" role="status"></p></form>`;
    const text = seasonText(seasonOn);
    if (!text) return `<p class="dir-season is-empty">${tools.icon('flag')}<span>${tr('Pon el día en que empieza la temporada y verás cuánto falta y cuántas personas terminaron.', 'Set the day your season starts to see how long is left and how many people have finished.')}</span><button class="btn btn-outline btn-small" type="button" data-season="open">${tr('Poner la fecha', 'Set the date')}</button></p>`;
    return `<p class="dir-season">${tools.icon('flag')}<span><strong>${text}</strong><small>${total ? tr(`${finished} de ${total} personas terminaron todo lo que les asignaste.`, `${finished} of ${total} people have finished everything you assigned.`) : tr('Todavía no hay cursos asignados.', 'No courses have been assigned yet.')}</small></span><button class="campus-link-btn" type="button" data-season="open">${tr('Cambiar', 'Change')}</button></p>`;
}

// ---------- Avisos: quien dirige ----------

const readOf = ({ people }) => people.filter((row) => row.readAt).length;
const readText = (notice) => tr(`${readOf(notice)} de ${notice.people.length} marcaron «Enterado»`, `${readOf(notice)} of ${notice.people.length} tapped “Got it”`);
const meter = (notice) => `<span class="org-meter" aria-hidden="true"><i style="width:${notice.people.length ? Math.round((readOf(notice) / notice.people.length) * 100) : 0}%"></i></span>`;

// Para no empezar de cero: llenan el título y el mensaje, y lo que va entre corchetes se cambia.
export const NOTICE_IDEAS = [
    [['Bienvenida', 'Welcome'], ['Te damos la bienvenida al equipo', 'Welcome to the team'], ['Nos alegra que estés aquí. Empieza por el primer curso de tu ruta y, si algo no se entiende, pide ayuda desde tu campus.', 'We’re glad you’re here. Start with the first course in your track and, if anything is unclear, ask for help from your campus.']],
    [['Día de llegada', 'Arrival day'], ['Tu día de llegada', 'Your arrival day'], ['Te esperamos el [día] a las [hora] en [lugar]. Antes de llegar, revisa tu lista de preparación.', 'We’ll see you on [day] at [time] at [place]. Before you arrive, check your preparation checklist.']],
    [['Reunión', 'Meeting'], ['Reunión del equipo', 'Team meeting'], ['Nos vemos el [día] a las [hora] en [lugar]. Vamos a hablar de [tema].', 'See you on [day] at [time] at [place]. We’ll talk about [topic].']]
];
export function noticesView(org, draft, tools) {
    const { members, notices, open } = org;
    const groups = groupsOf(members);
    const names = new Map(members.map((row) => [row.id, row.name]));
    const list = (title, rows) => (rows.length ? `<div><strong>${title}</strong><ul>${rows.map((row) => `<li>${esc(names.get(row.id) ?? '')}</li>`).join('')}</ul></div>` : '');
    const form = box('org-notice-title', tr('Escribe un aviso', 'Write a notice'), `<form id="org-notice" class="notice-form" novalidate>
        <div class="profile-field"><label for="notice-title">${tr('Título', 'Title')}</label><input id="notice-title" name="title" type="text" maxlength="120" value="${esc(draft.title)}" placeholder="${tr('Por ejemplo: Reunión el lunes a las 8', 'For example: Staff meeting on Monday at 8')}">
            <div class="task-ideas"><small>${tr('Empezar con:', 'Start with:')}</small>${NOTICE_IDEAS.map(([name], index) => `<button class="btn btn-outline btn-small" type="button" data-notice-idea="${index}">${tr(...name)}</button>`).join('')}</div></div>
        <div class="profile-field"><label for="notice-body">${tr('Mensaje (opcional)', 'Message (optional)')}</label><textarea id="notice-body" name="body" rows="4" maxlength="2000">${esc(draft.body)}</textarea></div>
        ${groups.length ? `<div class="profile-field"><label for="notice-group">${tr('Para', 'For')}</label><select id="notice-group" name="group"><option value="">${tr('Todo el equipo', 'The whole team')}</option>${groups.map((group) => `<option value="${esc(group)}"${group === draft.group ? ' selected' : ''}>${esc(group)}</option>`).join('')}</select></div>` : ''}
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Publicar aviso', 'Post notice')}</button><p class="profile-status" id="org-notice-status" role="status"></p></div></form>`,
    { hint: tr('Llega al campus de cada persona, sin correo, y ves quién lo leyó.', 'It reaches each person’s campus, with no email, and you can see who has read it.') });
    const posted = box('org-notices', tr('Avisos publicados', 'Posted notices'), notices.length ? `<ul class="notice-list">${notices.map((notice) => `<li data-notice="${esc(notice.id)}"><div class="notice-head"><h3>${esc(notice.title)}</h3>${groupTag(notice.group)}</div>
        <small>${day(notice.at)}${notice.author ? ` · ${esc(notice.author)}` : ''}</small>${notice.body ? `<p>${lines(notice.body)}</p>` : ''}
        ${notice.people.length ? `<details class="notice-read"><summary>${meter(notice)}<span>${readText(notice)}</span></summary><div class="notice-people">${list(tr('Falta', 'Not yet'), notice.people.filter((row) => !row.readAt))}${list(tr('Enterado', 'Got it'), notice.people.filter((row) => row.readAt))}</div></details>` : `<p class="dir-none">${tr('Hoy no hay nadie a quien le toque este aviso.', 'There is nobody this notice is for today.')}</p>`}
        <button class="campus-link-btn" type="button" data-notice-delete>${tr('Borrar', 'Delete')}<span class="sr-only">: ${esc(notice.title)}</span></button></li>`).join('')}</ul>`
        : none(tr('Todavía no has publicado avisos.', 'You haven’t posted any notices yet.')));
    return `${helpAsked(org)}<div class="dir-split is-even"><div>${posted}</div><div>${open ? form : ''}</div></div>`;
}

/** En el resumen de quien dirige: el último aviso y quién falta por leerlo. */
export function lastNotice({ notices }) {
    const [last] = notices;
    return box('dir-notice', tr('Avisos al equipo', 'Team notices'), last ? `<div class="notice-last"><strong>${esc(last.title)}</strong><small>${day(last.at)} · ${readText(last)}</small>${meter(last)}</div>` : none(tr('Escribe a todo tu equipo o a un grupo y mira quién lo leyó.', 'Write to your whole team or a group and see who has read it.')),
        { more: more('#team-notices', last ? tr('Ver avisos', 'See notices') : tr('Escribir un aviso', 'Write a notice')) });
}

// ---------- Avisos: el equipo ----------

const noticeBody = (notice) => `<h3>${esc(notice.title)}</h3><small>${day(notice.at)}${notice.author ? ` · ${esc(notice.author)}` : ''}${notice.group ? ` · ${esc(notice.group)}` : ''}</small>${notice.body ? `<p>${lines(notice.body)}</p>` : ''}`;
/** Los avisos de quien dirige: los nuevos, a la vista con su botón; los ya leídos, guardados debajo. */
export function memberNotices({ notices }) {
    if (!notices.length) return '';
    const fresh = notices.filter((notice) => !notice.readAt);
    const seen = notices.filter((notice) => notice.readAt);
    return box('team-notices', tr('Avisos de tu equipo', 'Notices from your team'), `${fresh.length ? `<ul class="notice-list">${fresh.map((notice) => `<li class="is-new" data-notice="${esc(notice.id)}">${noticeBody(notice)}<button class="btn btn-primary btn-small" type="button" data-notice-read>${tr('Enterado', 'Got it')}<span class="sr-only">: ${esc(notice.title)}</span></button></li>`).join('')}</ul>` : ''}
        ${seen.length ? `<details class="notice-seen"><summary>${tr(`Ya leídos (${seen.length})`, `Already read (${seen.length})`)}</summary><ul class="notice-list">${seen.map((notice) => `<li>${noticeBody(notice)}</li>`).join('')}</ul></details>` : ''}`, { tone: fresh.length ? 'has-news' : '' });
}

// ---------- Pedidos de ayuda ----------

const courseName = (track, id) => { const course = track.find((row) => row.id === id); return course ? esc(tr(course.titleEs, course.titleEn || course.titleEs)) : ''; };
/** Para quien dirige: quién espera una respuesta. Sin pedidos no ocupa lugar. */
export const helpAsked = ({ requests = [], track }) => (!requests.length ? '' : box('dir-help', tr('Te piden ayuda', 'Asking for your help'), `<ul class="notice-list">${requests.map((row) => `<li data-request="${esc(row.id)}"><div class="notice-head"><h3><a href="#students/${encodeURIComponent(row.person)}">${esc(row.name)}</a></h3></div>
        <small>${day(row.at)}${row.course ? ` · ${courseName(track, row.course)}` : ''}</small><p>${lines(row.message)}</p><button class="btn btn-primary btn-small" type="button" data-answer>${tr('Responder', 'Reply')}<span class="sr-only">: ${esc(row.name)}</span></button></li>`).join('')}</ul>`, { tone: 'has-news' }));
/** Para la persona del equipo: lo que pidió y lo que le respondieron. */
export const ownRequests = ({ requests = [], track }) => (!requests.length ? '' : box('team-help', tr('Tus pedidos de ayuda', 'Your requests for help'), `<ul class="notice-list">${requests.map((row) => `<li><small>${day(row.at)}${courseName(track, row.course) ? ` · ${courseName(track, row.course)}` : ''}</small><p>${lines(row.message)}</p>
        ${row.answeredAt ? `<div class="help-reply"><strong>${row.answeredBy ? esc(row.answeredBy) : tr('Tu organización', 'Your organization')}</strong><p>${row.reply ? lines(row.reply) : tr('Marcó tu pedido como atendido.', 'Marked your request as taken care of.')}</p></div>` : `<span class="due-badge">${tr('Esperando respuesta', 'Waiting for a reply')}</span>`}</li>`).join('')}</ul>`));

export function openHelp({ track, courses, directors }, course, save) {
    const mine = track.filter((row) => courses.some((item) => item.course === row.id));
    smallDialog(tr('Pedir ayuda', 'Ask for help'), `<p class="muted">${directors.length ? tr(`Le llega a ${esc(directors.join(', '))} en su campus.`, `It goes to ${esc(directors.join(', '))} in their campus.`) : tr('Le llega a quien dirige tu equipo.', 'It goes to whoever manages your team.')}</p>
        ${mine.length ? `<label for="help-course">${tr('¿Sobre qué?', 'What about?')}</label><select id="help-course" name="course"><option value="">${tr('Otra cosa', 'Something else')}</option>${mine.map((row) => `<option value="${esc(row.id)}"${row.id === course ? ' selected' : ''}>${courseName(track, row.id)}</option>`).join('')}</select>` : ''}
        <label for="help-text">${tr('Mensaje', 'Message')}</label><textarea id="help-text" name="message" rows="5" maxlength="1000" placeholder="${tr('Por ejemplo: necesito unos días más, o no entiendo la clase 2.', 'For example: I need a few more days, or I don’t understand lesson 2.')}"></textarea>`, tr('Enviar', 'Send'), async (fields) => {
        if (fields.message.value.trim().length < 3) { fields.message.focus(); throw new Error(tr('Escribe qué necesitas.', 'Write what you need.')); }
        await save({ course: fields.course?.value ?? '', message: fields.message.value });
    });
}
/** Más días para una persona. `row`: cómo va en ese curso. Sin fecha, vuelve a la del curso. */
export function openExtend({ track }, person, row, save) {
    const course = track.find((item) => item.id === row.course);
    const from = addDays(course.dueOn, 1).toLocaleDateString('en-CA');
    smallDialog(tr(`Más días para ${esc(person.name)}`, `More time for ${esc(person.name)}`), `<p>${courseName(track, course.id)}. ${tr('La fecha del equipo es el', 'The team’s due date is')} ${day(course.dueOn)}.</p>
        <label for="extend-day">${tr('Nueva fecha límite', 'New due date')}</label><input id="extend-day" name="day" type="date" min="${from}" value="${esc(row.extended ? row.dueOn : '')}">
        <p class="muted">${row.extended ? tr('Déjala vacía para volver a la fecha del equipo.', 'Leave it empty to go back to the team’s date.') : tr('Solo cambia para esta persona y se lo avisamos en su campus.', 'It only changes for this person, and we’ll let them know in their campus.')}</p>`, tr('Guardar', 'Save'), async (fields) => {
        const { value } = fields.day;
        if (!value && !row.extended) { fields.day.focus(); throw new Error(tr('Elige la nueva fecha.', 'Choose the new date.')); }
        if (value && value < from) { fields.day.focus(); throw new Error(tr('Elige un día después de la fecha límite del curso.', 'Choose a day after the course’s due date.')); }
        await save(value || null);
    });
}
export function openAnswer(request, save) {
    smallDialog(tr(`Responderle a ${esc(request.name)}`, `Reply to ${esc(request.name)}`), `<p class="help-quote">${lines(request.message)}</p><label for="help-reply">${tr('Tu respuesta', 'Your reply')}</label><textarea id="help-reply" name="reply" rows="5" maxlength="1000"></textarea>
        <p class="muted">${tr('Le llega en su campus, sin correo. Si ya hablaron, déjala vacía: el pedido queda como atendido.', 'It reaches them in their campus, with no email. If you’ve already talked, leave it empty and the request is marked as taken care of.')}</p>`, tr('Enviar', 'Send'), (fields) => save(fields.reply.value));
}

// ---------- Grupos y varias personas a la vez ----------

/** La barra que sale al marcar personas en «Estudiantes». */
export const chosenBar = (total, tools) => (!total ? '' : `<div class="dir-chosen" role="group" aria-label="${tr('Personas marcadas', 'Selected people')}"><strong role="status">${count(total, 'persona marcada', 'personas marcadas', 'person selected', 'people selected')}</strong>
    <button class="btn btn-primary btn-small" type="button" data-many="remind">${tools.icon('bell')} ${tr('Recordarles', 'Remind them')}</button><button class="btn btn-outline btn-small" type="button" data-many="course">${tools.icon('plus')} ${tr('Asignar un curso', 'Assign a course')}</button>
    <button class="btn btn-outline btn-small" type="button" data-many="group">${tools.icon('user')} ${tr('Poner en un grupo', 'Put in a group')}</button><button class="btn btn-outline btn-small" type="button" data-many="write">${tools.icon('mail')} ${tr('Escribir correo', 'Write an email')}</button><button class="campus-link-btn" type="button" data-many="none">${tr('Quitar marcas', 'Clear selection')}</button></div>`);

// Una ventana pequeña con un formulario. `done` recibe el formulario; si falla, el error se dice ahí mismo y no se pierde lo escrito.
export function smallDialog(title, body, action, done) {
    const dialog = document.createElement('dialog');
    dialog.className = 'keys-dialog remind-dialog';
    dialog.setAttribute('aria-labelledby', 'small-title');
    dialog.innerHTML = `<div class="section-dialog-head"><h2 id="small-title">${title}</h2><button class="icon-btn" type="button" data-close aria-label="${tr('Cerrar', 'Close')}">✕</button></div>
        <form class="remind-body" novalidate>${body}<div class="remind-actions"><button class="btn btn-primary" type="submit">${action}</button></div><p class="profile-status" role="status"></p></form>`;
    dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target.closest('[data-close]')) dialog.close(); });
    dialog.addEventListener('keydown', (event) => event.stopPropagation());
    dialog.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = dialog.querySelector('[type="submit"]');
        if (button.disabled) return;
        button.disabled = true;
        try { await done(event.target.elements); dialog.close(); } catch (error) { dialog.querySelector('[role="status"]').textContent = error.message; } finally { button.disabled = false; }
    });
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
}
const namesOf = (people) => `<p class="muted">${people.map((row) => esc(row.name)).join(', ')}</p>`;

export function openGroup({ members }, people, save) {
    const groups = groupsOf(members);
    const now = new Set(people.map((row) => row.group));
    smallDialog(tr('Poner en un grupo', 'Put in a group'), `${namesOf(people)}<label for="group-name">${tr('Nombre del grupo', 'Group name')}</label><input id="group-name" name="group" type="text" maxlength="40" list="group-list" autocomplete="off" value="${esc(now.size === 1 ? [...now][0] ?? '' : '')}" placeholder="${tr('Cabaña Norte, cocina, guías…', 'North cabin, kitchen, guides…')}">
        <datalist id="group-list">${groups.map((group) => `<option value="${esc(group)}"></option>`).join('')}</datalist><p class="muted">${tr('Cada persona está en un solo grupo. Déjalo vacío para quitarla del suyo.', 'Each person is in one group only. Leave it empty to take them out of theirs.')}</p>`, tr('Guardar', 'Save'), (fields) => save(fields.group.value.trim()));
}
export function openCourse({ track }, people, choose) {
    smallDialog(tr('Asignar un curso', 'Assign a course'), `${namesOf(people)}<fieldset class="org-who"><legend>${tr('¿Qué curso?', 'Which course?')}</legend>${track.map((course, index) => `<label class="profile-check"><input type="radio" name="course" value="${esc(course.id)}"${index ? '' : ' checked'}> <span>${esc(tr(course.titleEs, course.titleEn || course.titleEs))}</span></label>`).join('')}</fieldset>
        <p class="muted">${tr('Quienes ya lo tienen lo conservan. En el paso siguiente pones la fecha y guardas.', 'Anyone who already has it keeps it. In the next step you set the date and save.')}</p>`, tr('Continuar', 'Continue'), async (fields) => choose(fields.course.value));
}
export { groupTag };
