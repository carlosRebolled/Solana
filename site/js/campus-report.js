// El informe del equipo (#report) y el registro de formación de cada persona: quién va bien, quién necesita ayuda y qué conviene hacer,
// con la tabla completa para descargar o imprimir. Todo sale de lo que ya se ve en el campus; las cuentas son funciones sin pantalla.
import { tr, esc } from './ui.js';
import { count, day } from './campus-kit.js';
import { schoolToday } from './course-sale.js';
import { plusDays } from './school-time.js';
import { verifyUrl } from './certificates.js';
import { dueText, pill, statePill, titleOf } from './campus-training.js';
import { DUE_SOON, box, daysTo, face, none } from './campus-team-kit.js';
import { lastOf, reasonsFor, standing, studentsOf } from './campus-direction.js';
import { seasonText } from './campus-team-life.js';

const QUIET = 14; // días sin actividad con algo pendiente
const DAY = 864e5;
const plainTitle = (row) => tr(row.titleEs, row.titleEn || row.titleEs);
const mean = (list) => (list.length ? Math.round(list.reduce((sum, value) => sum + value, 0) / list.length) : null);
const person = (member) => `<a href="#students/${encodeURIComponent(member.id)}">${esc(member.name)}</a>`;
const quietDays = (member, now) => { const last = lastOf(member.courses); return last ? Math.floor((now - new Date(last)) / DAY) : null; };

/** Las personas repartidas en quienes van bien y quienes necesitan ayuda, con el motivo. Sin cursos no se cuentan. */
export function sortPeople({ members, track }, now = Date.now()) {
    const good = [];
    const help = [];
    for (const member of studentsOf(members).filter((row) => row.courses.length)) {
        const why = reasonsFor(member, track);
        const quiet = quietDays(member, now);
        if (why) help.push({ member, order: why.order, tone: why.tone, tag: why.tag, text: why.text });
        else if (standing(member) !== 'finished' && quiet !== null && quiet >= QUIET) help.push({ member, order: 1.5, tone: 'going', tag: tr('Sin actividad', 'Inactive'), text: tr(`No entra a sus clases hace ${quiet} días`, `Hasn’t opened a lesson in ${quiet} days`) });
        else if (standing(member) !== 'new') good.push(member);
    }
    return { good, help: help.sort((a, b) => a.order - b.order) };
}

/** Los temas por reforzar de todo el equipo, primero el que más personas comparten. */
export function sharedTopics({ members, track }) {
    const topics = new Map();
    for (const member of studentsOf(members)) for (const row of member.courses) for (const topic of row.topics) {
        const key = `${row.course}/${topic.titleEs}`;
        topics.set(key, { topic, course: track.find((course) => course.id === row.course), people: [...topics.get(key)?.people ?? [], member] });
    }
    return [...topics.values()].sort((a, b) => b.people.length - a.people.length);
}

// El día de Costa Rica de una fecha con hora, y si cae entre dos días (vacío: sin límite de ese lado).
const dayOf = (at) => schoolToday(new Date(at));
const between = (date, { from, to }) => (!from || date >= from) && (!to || date <= to);

/** Lo que pasó entre dos días, los dos incluidos: cursos terminados, tareas entregadas y personas que estudiaron. */
export function activityBetween({ members }, range) {
    const inside = (at) => Boolean(at) && between(dayOf(at), range);
    const students = studentsOf(members);
    const rows = students.flatMap((member) => member.courses);
    const studied = (row) => row.studied.some((date) => between(date, range)) || inside(row.finishedAt) || row.works.some((work) => inside(work.submittedAt));
    return {
        finished: rows.filter((row) => inside(row.finishedAt)).length,
        handed: rows.flatMap((row) => row.works).filter((work) => inside(work.submittedAt)).length,
        active: students.filter((member) => member.courses.some(studied)).length, students: students.length
    };
}

// Qué conviene hacer: solo lo que hoy aplica, con el botón o el enlace para hacerlo.
function nextSteps(org) {
    const { track, members, seasonOn } = org;
    const students = studentsOf(members);
    const late = students.filter((row) => standing(row) === 'late');
    const idle = students.filter((row) => !row.courses.length);
    const used = track.filter((course) => students.some((row) => row.courses.some((own) => own.course === course.id && own.state !== 'finished')));
    const undated = used.filter((course) => !course.dueOn);
    const soon = used.filter((course) => course.dueOn && daysTo(course.dueOn) >= 0 && daysTo(course.dueOn) <= DUE_SOON);
    const [topic] = sharedTopics(org);
    const pending = students.filter((row) => row.courses.length && standing(row) !== 'finished').length;
    const go = (href, text) => `<a class="btn btn-outline btn-small" href="${href}">${text}</a>`;
    return [
        late.length && [tr(`Recuérdales a ${count(late.length, 'persona', 'personas', '', '')} con atraso`, `Remind ${count(late.length, '', '', 'person', 'people')} who ${late.length === 1 ? 'is' : 'are'} overdue`), late.map((row) => esc(row.name)).join(', '), `<button class="btn btn-primary btn-small" type="button" data-remind="late">${tr('Recordarles', 'Remind them')}</button>`],
        soon.length && [tr(`Revisa ${count(soon.length, 'curso que vence', 'cursos que vencen', '', '')} esta semana`, `Check on ${count(soon.length, '', '', 'course', 'courses')} due this week`), soon.map((course) => `${titleOf(course)} (${dueText(course.dueOn)})`).join(', '), go('#assign', tr('Ver asignaciones', 'See assignments'))],
        idle.length && [tr(`Asigna un curso a ${count(idle.length, 'persona que no tiene', 'personas que no tienen', '', '')} ninguno`, `Assign a course to ${count(idle.length, '', '', 'person', 'people')} without one`), idle.map((row) => esc(row.name)).join(', '), go('#assign', tr('Asignar', 'Assign'))],
        topic && [topic.people.length === 1 ? tr(`Repasa «${titleOf(topic.topic)}» con ${esc(topic.people[0].name)}`, `Go over “${titleOf(topic.topic)}” with ${esc(topic.people[0].name)}`) : tr(`Repasa «${titleOf(topic.topic)}» con el equipo`, `Go over “${titleOf(topic.topic)}” with the team`), topic.people.length === 1 ? titleOf(topic.course) : topic.people.map((row) => esc(row.name)).join(', '), ''],
        undated.length && [tr('Pon una fecha de fin', 'Set a end date'), undated.map(titleOf).join(', '), go('#assign', tr('Poner fecha', 'Set a date'))],
        seasonOn && daysTo(seasonOn) >= 0 && pending && [seasonText(seasonOn), tr(`A ${pending === 1 ? '1 persona todavía le' : `${pending} personas todavía les`} falta algo por terminar.`, `${count(pending, '', '', 'person', 'people')} still ${pending === 1 ? 'has' : 'have'} something to finish.`), '']
    ].filter(Boolean);
}

// De un vistazo: una fila por persona y una columna por curso, y por cada cosa que quien dirige comprueba en persona. Con una sola columna
// no dice más que la tabla de abajo.
function matrixBox({ track, members, tasks = [] }) {
    const students = studentsOf(members);
    const courses = track.filter((course) => students.some((row) => row.courses.some((own) => own.course === course.id)));
    const checks = tasks.filter((task) => task.inPerson && task.people.length);
    if (!students.length || courses.length + checks.length < 2) return '';
    const blank = `<span class="is-none"><span aria-hidden="true">—</span><span class="sr-only">${tr('no le toca', 'not assigned')}</span></span>`;
    const cells = (member) => [...courses.map((course) => { const own = member.courses.find((row) => row.course === course.id); return own ? statePill(own) : blank; }),
        ...checks.map((task) => { const own = task.people.find((row) => row.id === member.id); return own ? (own.doneAt ? pill('done', tr('Comprobado', 'Checked')) : pill('new', tr('Pendiente', 'Pending'))) : blank; })];
    return `<section class="campus-box dir-scroll" aria-labelledby="report-matrix" tabindex="0"><h2 class="report-title" id="report-matrix">${tr('Todo el equipo de un vistazo', 'Your whole team at a glance')}</h2><table class="dir-table is-matrix"><thead><tr><th scope="col">${tr('Persona', 'Person')}</th>${courses.map((course) => `<th scope="col">${titleOf(course)}</th>`).join('')}${checks.map((task) => `<th scope="col">${esc(task.title)}<small>${tr('en persona', 'in person')}</small></th>`).join('')}</tr></thead>
        <tbody>${students.map((member) => `<tr><th scope="row">${person(member)}</th>${cells(member).map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`;
}

const PERIODS = [['7', () => tr('Últimos 7 días', 'Last 7 days')], ['30', () => tr('Últimos 30 días', 'Last 30 days')], ['90', () => tr('Últimos 90 días', 'Last 90 days')], ['0', () => tr('Todo', 'All time')], ['custom', () => tr('Fechas elegidas', 'Chosen dates')]];
/** Las fechas de un período del informe: los últimos días contando hoy; «Todo» no lleva fechas. */
export function periodOf(value, today = schoolToday()) {
    if (!Number(value)) return { value, from: '', to: '' };
    return { value, from: plusDays(today, 1 - Number(value)), to: today };
}
const rangeText = ({ from, to }) => {
    const [start, end] = [from, to].map((date) => date && day(date, { dateStyle: 'medium' }));
    if (from && to) return from === to ? tr(`Actividad del ${start}`, `Activity on ${start}`) : tr(`Actividad del ${start} al ${end}`, `Activity from ${start} to ${end}`);
    if (from) return tr(`Actividad desde el ${start}`, `Activity since ${start}`);
    return to ? tr(`Actividad hasta el ${end}`, `Activity until ${end}`) : tr('Toda la actividad', 'All activity');
};
/** Lo único del informe que cambia con las fechas: se vuelve a dibujar sin tocar los campos. */
export function activityView(org, period, tools) {
    const seen = activityBetween(org, period);
    return `<dl class="campus-stats is-three">${tools.statCard(tr('Cursos terminados', 'Courses finished'), String(seen.finished), 'check')}${tools.statCard(tr('Tareas entregadas', 'Assignments submitted'), String(seen.handed), 'upload')}${tools.statCard(tr('Personas que estudiaron', 'People who studied'), `${seen.active}<small>/${seen.students}</small>`, 'user')}</dl>
        <p class="dir-note" role="status">${rangeText(period)}. ${tr('Lo demás del informe muestra cómo va el equipo hoy.', 'The rest of the report shows how your team is doing today.')}</p>`;
}
export function reportView(org, period, tools) {
    const students = studentsOf(org.members);
    if (!students.some((row) => row.courses.length) && !org.records.length) return `<div class="campus-empty is-row"><p>${tr('El informe se arma solo cuando tu equipo tenga cursos asignados.', 'The report builds itself once your team has courses assigned.')}</p><a class="btn btn-primary btn-small" href="#assign">${tr('Asignar un curso', 'Assign a course')}</a></div>`;
    const { good, help } = sortPeople(org);
    const steps = nextSteps(org);
    const topics = sharedTopics(org);
    const rows = students.flatMap((member) => member.courses.map((row) => ({ member, row })));
    return `<div class="dir-tools"><label><span>${tr('Actividad de', 'Activity from')}</span><select id="report-period">${PERIODS.map(([value, name]) => `<option value="${value}"${value === period.value ? ' selected' : ''}>${name()}</option>`).join('')}</select></label>
            ${[['from', tr('Desde', 'From')], ['to', tr('Hasta', 'To')]].map(([side, name]) => `<label class="is-date"><span>${name}</span><input type="date" id="report-${side}" value="${period[side]}" max="${schoolToday()}"></label>`).join('')}
            <div class="dir-tools-end"><button class="btn btn-primary btn-small" type="button" data-report="pdf">${tools.icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button><button class="btn btn-outline btn-small" type="button" data-report="csv">${tools.icon('download')} ${tr('Descargar para Excel (CSV)', 'Download for Excel (CSV)')}</button></div></div>
        <div id="report-activity">${activityView(org, period, tools)}</div>
        ${steps.length ? box('report-next', tr('Qué conviene hacer', 'What to do next'), `<ol class="report-steps">${steps.map(([title, text, action]) => `<li><div><strong>${title}</strong><small>${text}</small></div>${action}</li>`).join('')}</ol>`) : ''}
        <div class="dir-split is-even"><div>${box('report-help', tr('Quién necesita ayuda', 'Who needs help'), help.length ? `<ul class="dir-list">${help.map(({ member, tone, tag, text }) => `<li>${face(member.name)}<div>${person(member)}<small>${text}</small></div>${pill(tone, tag)}</li>`).join('')}</ul>` : none(tr('Nadie por ahora.', 'Nobody right now.')))}</div>
        <div>${box('report-good', tr('Quién va bien', 'Who is doing well'), good.length ? `<ul class="report-good">${good.map((member) => `<li>${face(member.name, 'small')}${person(member)}</li>`).join('')}</ul>` : none(tr('Todavía nadie ha avanzado sin pendientes.', 'Nobody is on track yet.')))}
        ${topics.length ? box('report-topics', tr('Temas para repasar juntos', 'Topics to go over together'), `<ul class="dir-list">${topics.slice(0, 5).map(({ topic, course, people }) => `<li><div><strong>${titleOf(topic)}</strong><small>${titleOf(course)} · ${people.map((row) => esc(row.name)).join(', ')}</small></div><small>${count(people.length, 'persona', 'personas', 'person', 'people')}</small></li>`).join('')}</ul>`) : ''}</div></div>
        ${matrixBox(org)}
        ${rows.length ? `<section class="campus-box dir-scroll" aria-labelledby="report-table" tabindex="0"><h2 class="report-title" id="report-table">${tr('Registro del equipo', 'Team record')}</h2><table class="dir-table"><thead><tr><th scope="col">${tr('Persona', 'Person')}</th><th scope="col">${tr('Curso', 'Course')}</th><th scope="col">${tr('Clases', 'Lessons')}</th><th scope="col">${tr('Estado', 'Status')}</th><th scope="col">${tr('Nota', 'Grade')}</th><th scope="col">${tr('Terminado', 'Finished')}</th></tr></thead>
            <tbody>${rows.map(({ member, row }) => `<tr><th scope="row">${person(member)}</th><td>${titleOf(org.track.find((course) => course.id === row.course))}</td><td>${row.done} / ${row.lessons}</td><td>${statePill(row)}</td><td>${row.grade ?? '—'}</td><td>${row.finishedAt ? day(row.finishedAt, { dateStyle: 'medium' }) : '—'}</td></tr>`).join('')}</tbody></table></section>` : ''}
        ${historyBox(org)}
        <p class="dir-note">${tr('El informe muestra el avance en los cursos de Solara. No certifica que alguien cumpla requisitos legales ni de seguridad.', 'This report shows progress in Solara courses. It does not certify that anyone meets legal or safety requirements.')}</p>`;
}

// Lo que quedó de quien salió del equipo o de un curso que ya no tiene: como iba ese día.
const historyBox = ({ records }) => (!records.length ? '' : box('report-history', tr('Historial', 'History'), `<ul class="dir-list">${records.map((row) => `<li>${face(row.name)}<div><strong>${esc(row.name)}</strong><small>${titleOf(row)} · ${tr(`${row.done} de ${row.lessons} clases`, `${row.done} of ${row.lessons} lessons`)}${row.grade === null ? '' : ` · ${tr('nota', 'grade')} ${row.grade} / 100`}${row.folio ? ` · <a href="${esc(verifyUrl(row.folio))}" target="_blank" rel="noopener">${esc(row.folio)}</a>` : ''}</small></div><small>${row.here ? tr('Curso retirado el', 'Course removed on') : tr('Salió el', 'Left on')} ${day(row.closedAt, { dateStyle: 'medium' })}</small></li>`).join('')}</ul>`,
    { hint: tr('Lo que hicieron quienes ya salieron del equipo, y los cursos que ya no están asignados. Lo que hagan después es suyo y no aparece.', 'What people who have left the team did, and courses that are no longer assigned. Anything they do afterwards is theirs and is not shown.') }));

// ---------- Archivos ----------

const stateWord = (row) => (row.late ? tr('Atrasado', 'Overdue') : { new: tr('Sin empezar', 'Not started'), started: tr('En curso', 'In progress'), finished: tr('Terminado', 'Finished') }[row.state]);
const allRows = ({ members, track, records }) => [
    ...studentsOf(members).flatMap((member) => member.courses.map((row) => ({ name: member.name, email: member.email, group: member.group ?? '', course: plainTitle(track.find((course) => course.id === row.course)), row, left: '' }))),
    ...records.map((row) => ({ name: row.name, email: row.email, group: '', course: plainTitle(row), row, left: row.closedAt.slice(0, 10) }))
];
export function reportFile(org) {
    const names = [tr('Persona', 'Person'), tr('Correo', 'Email'), tr('Grupo', 'Group'), tr('Curso', 'Course'), tr('Clases vistas', 'Lessons watched'), tr('Clases', 'Lessons'), tr('Estado', 'Status'), tr('Nota', 'Grade'), tr('Terminado', 'Finished'), tr('Certificado', 'Certificate'), tr('Dejó de estar asignado', 'No longer assigned since')];
    return { names, rows: allRows(org).map(({ name, email, group, course, row, left }) => Object.fromEntries([name, email, group, course, row.done, row.lessons, stateWord(row), row.grade ?? '', row.finishedAt?.slice(0, 10) ?? '', row.folio ?? '', left].map((value, index) => [names[index], value]))) };
}
export const FOOTER = 'Solara · solarafieldschool.com';
const short = (date) => (date ? day(date, { dateStyle: 'medium' }) : '');
export const DISCLAIMER = () => tr('Avance en cursos de Solara. No es una acreditación oficial ni certifica requisitos legales o de seguridad.', 'Progress in Solara courses. It is not an official accreditation and does not certify legal or safety requirements.');

/** Los datos del informe en PDF, para downloadStatement (campus-papers.js). */
export function reportPaper(org, period) {
    const seen = activityBetween(org, period);
    const rows = allRows(org);
    const finished = rows.filter(({ row }) => row.state === 'finished').length;
    const average = mean(rows.map(({ row }) => row.grade).filter((grade) => grade !== null));
    return {
        footer: FOOTER, title: tr('Informe de formación', 'Training report'), kicker: tr('Organizaciones', 'Organizations'),
        facts: [[tr('Organización', 'Organization'), org.name], [tr('Fecha del informe', 'Report date'), day(new Date())], ...(org.seasonOn ? [[tr('Inicio de temporada', 'Season start'), day(org.seasonOn)]] : []), [tr('Dirige', 'Managed by'), org.directors.join(', ')]],
        summary: [[String(studentsOf(org.members).length), tr('personas en el equipo', 'people on the team')], [`${finished} / ${rows.length}`, tr('cursos terminados', 'courses finished')], [average === null ? '—' : `${average} / 100`, tr('nota promedio', 'average grade')]],
        columns: [{ label: tr('Persona', 'Person'), width: .24 }, { label: tr('Curso', 'Course'), width: .3 }, { label: tr('Clases', 'Lessons'), width: .1 }, { label: tr('Estado', 'Status'), width: .15 }, { label: tr('Nota', 'Grade'), width: .07 }, { label: tr('Terminado', 'Finished'), width: .14 }],
        rows: rows.map(({ name, course, row, left }) => [name, course, `${row.done} / ${row.lessons}`, `${stateWord(row)}${left ? ` (${tr('hasta el', 'until')} ${short(left)})` : ''}`, row.grade === null ? '' : String(row.grade), short(row.finishedAt)]),
        notes: [`${rangeText(period)}: ${[count(seen.finished, 'curso terminado', 'cursos terminados', 'course finished', 'courses finished'), count(seen.handed, 'tarea entregada', 'tareas entregadas', 'assignment submitted', 'assignments submitted'), tr(`${seen.active} de ${seen.students} personas estudiaron`, `${seen.active} of ${seen.students} people studied`)].join(' · ')}.`, DISCLAIMER()]
    };
}
/** El registro de una persona, para ella misma: los cursos que le asignó su organización. */
export function trainingRecord(org, name) {
    const finished = org.courses.filter((row) => row.state === 'finished').length;
    return {
        footer: FOOTER, title: tr('Registro de formación', 'Training record'), kicker: tr('Registro personal', 'Personal record'),
        facts: [[tr('Nombre', 'Name'), name], [tr('Organización', 'Organization'), org.name], [tr('En el equipo desde', 'On the team since'), day(org.joinedAt)], [tr('Fecha', 'Date'), day(new Date())]],
        summary: [[`${finished} / ${org.courses.length}`, tr('cursos terminados', 'courses finished')], [String(org.courses.reduce((sum, row) => sum + row.done, 0)), tr('clases vistas', 'lessons watched')]],
        columns: [{ label: tr('Curso', 'Course'), width: .36 }, { label: tr('Clases', 'Lessons'), width: .12 }, { label: tr('Estado', 'Status'), width: .16 }, { label: tr('Nota', 'Grade'), width: .08 }, { label: tr('Certificado', 'Certificate'), width: .28 }],
        rows: org.courses.map((row) => [plainTitle(org.track.find((course) => course.id === row.course)), `${row.done} / ${row.lessons}`, stateWord({ ...row, late: false }), row.grade === null ? '' : String(row.grade), row.folio ? `${row.folio} · ${short(row.finishedAt)}` : '']),
        notes: [DISCLAIMER()]
    };
}
