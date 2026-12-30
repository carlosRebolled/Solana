// Lo que quien dirige planea para su equipo: puestos y sedes (#positions), plan del año (#year-plan), manuales (#handbooks) y competencias e
// impacto (#skills); y la encuesta del piloto en su inicio. Aquí se dibuja y se atiende cada formulario; pedir los datos otra vez y volver a
// dibujar lo hace campus-organization.js, que pasa `run`.
import { $, tr, esc } from './ui.js';
import { ask } from './ask.js';
import { addDays, count, day, making, pdfText } from './campus-kit.js';
import { schoolToday } from './course-sale.js';
import { toCsv } from './csv.js';
import { saveFile } from './save-file.js';
import { box, face, none } from './campus-team-kit.js';
import { REVIEW_BELOW, pill, titleOf } from './campus-training.js';
import { studentsOf } from './campus-direction.js';
import { DISCLAIMER, FOOTER, activityIn, sharedTopics } from './campus-report.js';
import { downloadStatement } from './campus-papers.js';
import { refreshOn } from './team-rules.js';

const plain = (row) => tr(row.titleEs, row.titleEn || row.titleEs);
const short = (date) => day(date, { dateStyle: 'medium' });
const field = (id, label, control, hint = '') => `<div class="profile-field"><label for="${id}">${label}</label>${control}${hint ? `<p class="profile-hint">${hint}</p>` : ''}</div>`;
const option = (value, text, chosen) => `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${esc(text)}</option>`;
const actions = (text, id, extra = '') => `<div class="profile-actions"><button class="btn btn-primary" type="submit">${text}</button>${extra}<p class="profile-status" id="${id}" role="status"></p></div>`;
const drop = (attr, id, about) => `<button class="campus-link-btn" type="button" ${attr}="${esc(id)}">${tr('Borrar', 'Delete')}<span class="sr-only">: ${esc(about)}</span></button>`;

let editing = null; // el puesto que se está cambiando
let only = ''; // el puesto o la sede elegidos en «Competencias»
let quarter = ''; // el trimestre del resumen

/** El trimestre de un día: «2027-1». */
export const quarterOf = (date) => `${date.slice(0, 4)}-${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
const shift = (value, step) => { const [year, part] = value.split('-').map(Number); const at = year * 4 + part - 1 + step; return `${Math.floor(at / 4)}-${(at % 4) + 1}`; };
export const quarterName = (value) => { const [year, part] = value.split('-'); return tr(`Trimestre ${part} de ${year}`, `Q${part} ${year}`); };
/** Primer y último día de un trimestre. */
export function quarterDays(value) {
    const [year, part] = value.split('-').map(Number);
    const iso = (date) => date.toISOString().slice(0, 10);
    return [iso(new Date(Date.UTC(year, part * 3 - 3, 1))), iso(new Date(Date.UTC(year, part * 3, 0)))];
}

// ---------- Puestos y sedes ----------

const WHO = () => [['all', tr('Todo el personal', 'All staff')], ['new', tr('Solo personal nuevo', 'New staff only')], ['returning', tr('Solo quien regresa', 'Returning staff only')]];
function positionForm({ track }, position) {
    const chosen = new Map((position?.courses ?? []).map((row) => [row.course, row.who]));
    return `<form id="org-position" class="notice-form" novalidate data-position="${esc(position?.id ?? '')}">
        ${field('position-name', tr('Nombre del puesto', 'Position name'), `<input id="position-name" name="name" type="text" maxlength="60" value="${esc(position?.name ?? '')}" placeholder="${tr('Por ejemplo: consejero de cabaña', 'For example: cabin counselor')}">`)}
        <fieldset class="grow-courses"><legend>${tr('Cursos obligatorios de este puesto', 'Required courses for this position')}</legend>${track.length ? track.map((course) => `<div><label><input type="checkbox" name="course" value="${esc(course.id)}"${chosen.has(course.id) ? ' checked' : ''}> <span>${titleOf(course)}</span></label>
            <select name="who-${esc(course.id)}" aria-label="${tr('Para quién', 'For whom')}: ${titleOf(course)}">${WHO().map(([value, text]) => option(value, text, chosen.get(course.id) ?? 'all')).join('')}</select></div>`).join('') : `<p>${tr('Tu ruta todavía no tiene cursos.', 'Your track has no courses yet.')}</p>`}</fieldset>
        ${field('position-months', tr('Repasar cada tantos meses (opcional)', 'Refresher every so many months (optional)'), `<input id="position-months" name="months" type="number" min="1" max="60" inputmode="numeric" value="${position?.months ?? ''}">`, tr('Al cumplirse, le avisamos a la persona que toca repasar. Su certificado sigue siendo válido.', 'When the time comes, we tell the person it’s time for a refresher. Their certificate is still valid.'))}
        ${actions(position ? tr('Guardar puesto', 'Save position') : tr('Crear puesto', 'Create position'), 'org-position-status', position ? `<button class="btn btn-outline" type="button" data-grow-edit="">${tr('Cancelar', 'Cancel')}</button>` : '')}</form>`;
}
export function positionsView(org) {
    const { positions, sites, track, members } = org;
    const students = studentsOf(members);
    const courseOf = (id) => track.find((row) => row.id === id);
    const list = positions.length ? `<ul class="notice-list">${positions.map((row) => { const people = students.filter((member) => member.position === row.id).length; return `<li><div class="notice-head"><h3>${esc(row.name)}</h3>${pill(people ? 'going' : 'quiet', count(people, 'persona', 'personas', 'person', 'people'))}</div>
            <p>${row.courses.filter((item) => courseOf(item.course)).map((item) => `${titleOf(courseOf(item.course))}${item.who === 'all' ? '' : ` (${item.who === 'new' ? tr('personal nuevo', 'new staff') : tr('quien regresa', 'returning staff')})`}`).join(' · ') || tr('Sin cursos todavía', 'No courses yet')}</p>
            ${row.months ? `<small>${tr(`Repaso cada ${count(row.months, 'mes', 'meses')}`, `Refresher every ${count(row.months, '', '', 'month', 'months')}`)}</small>` : ''}
            <p class="grow-links"><button class="campus-link-btn" type="button" data-grow-edit="${esc(row.id)}">${tr('Cambiar', 'Edit')}<span class="sr-only">: ${esc(row.name)}</span></button>${drop('data-grow-position', row.id, row.name)}</p></li>`; }).join('')}</ul>` : none(tr('Todavía no hay puestos. Crea el primero y elige sus cursos.', 'There are no positions yet. Create the first one and choose its courses.'));
    const position = positions.find((row) => row.id === editing);
    const people = students.length ? `<div class="dir-scroll"><table class="dir-table grow-people"><thead><tr>${[tr('Persona', 'Person'), tr('Puesto', 'Position'), tr('Sede o área', 'Site or department'), tr('Último día', 'Last day')].map((text) => `<th scope="col">${text}</th>`).join('')}</tr></thead><tbody>${students.map((row) => `<tr data-grow-person="${esc(row.id)}"><th scope="row"><a href="#students/${encodeURIComponent(row.id)}">${esc(row.name)}</a><small>${row.returning ? tr('Regresa', 'Returning') : tr('Personal nuevo', 'New staff')}</small></th>
        <td><select data-place="position" aria-label="${tr('Puesto de', 'Position of')} ${esc(row.name)}">${option('', tr('Sin puesto', 'No position'), row.position ?? '')}${positions.map((item) => option(item.id, item.name, row.position)).join('')}</select></td>
        <td><select data-place="site" aria-label="${tr('Sede de', 'Site of')} ${esc(row.name)}">${option('', tr('Sin sede', 'No site'), row.site ?? '')}${sites.map((item) => option(item.id, item.name, row.site)).join('')}</select></td>
        <td><input type="date" data-place="ends" min="${schoolToday()}" value="${row.endsOn ?? ''}" aria-label="${tr('Último día de', 'Last day of')} ${esc(row.name)}"></td></tr>`).join('')}</tbody></table></div>` : none(tr('Invita a tu equipo para darle puestos.', 'Invite your team to give them positions.'));
    return `<div class="dir-split is-even"><div>${box('grow-positions', tr('Puestos', 'Positions'), list, { hint: tr('Al dar un puesto, la persona recibe sus cursos sola.', 'When you give someone a position, they get its courses automatically.') })}</div>
        <div>${box('grow-position-form', position ? tr('Cambiar puesto', 'Edit position') : tr('Puesto nuevo', 'New position'), positionForm(org, position))}</div></div>
        ${box('grow-people', tr('Quién ocupa cada puesto', 'Who holds each position'), people, { hint: tr('Para voluntarios y personal temporal, pon su último día: al pasar, su asiento queda libre y conservan su cuenta y sus certificados.', 'For volunteers and temporary staff, set their last day: after it, their seat is free again and they keep their account and certificates.') })}
        ${box('grow-sites', tr('Sedes y áreas', 'Sites and departments'), `${sites.length ? `<ul class="grow-chips">${sites.map((row) => `<li><span>${esc(row.name)} · ${students.filter((member) => member.site === row.id).length}</span>${drop('data-grow-site', row.id, row.name)}</li>`).join('')}</ul>` : ''}
            <form id="org-site" class="notice-form grow-inline" novalidate>${field('site-name', tr('Sede o área nueva', 'New site or department'), '<input id="site-name" name="name" type="text" maxlength="60">')}${actions(tr('Agregar', 'Add'), 'org-site-status')}</form>`)}`;
}

// ---------- Plan del año ----------

/** Lo que conviene hacer con los datos de hoy. Son reglas fijas, no predicciones; cada una dice de dónde sale. */
export function suggestions(org, today = schoolToday()) {
    const { positions, track, members } = org;
    const students = studentsOf(members);
    const list = [];
    const free = students.filter((row) => !row.position);
    if (positions.length && free.length) list.push([tr(`${count(free.length, 'persona no tiene puesto y no recibe', 'personas no tienen puesto y no reciben')} cursos automáticamente.`, `${count(free.length, '', '', 'person has', 'people have')} no position, so they don’t get courses automatically.`), '#positions', tr('Dar puestos', 'Give positions')]);
    for (const row of positions.filter((item) => !item.courses.length)) list.push([tr(`El puesto «${row.name}» no tiene cursos.`, `The “${row.name}” position has no courses.`), '#positions', tr('Elegir cursos', 'Choose courses')]);
    for (const { topic, course, people } of sharedTopics(org).filter((row) => row.people.length > 1).slice(0, 2)) list.push([tr(`${people.length} personas fallaron en «${plain(topic)}» (${plain(course)}). Convendría repasarlo en persona.`, `${people.length} people had trouble with “${plain(topic)}” (${plain(course)}). It’s worth going over in person.`), '#checklist', tr('Agregarlo a la lista', 'Add it to the checklist')]);
    const soon = addDays(today, 30).toLocaleDateString('en-CA');
    const again = students.flatMap((member) => member.courses.map((row) => refreshOn(row, positions.find((item) => item.id === member.position)?.months))).filter((on) => on && on <= soon).length;
    if (again) list.push([tr(`${count(again, 'curso toca', 'cursos tocan')} repaso en los próximos 30 días.`, `${count(again, '', '', 'course is', 'courses are')} due for a refresher in the next 30 days.`), '#skills', tr('Ver competencias', 'See skills')]);
    for (const course of track.filter((row) => !students.some((member) => member.courses.some((own) => own.course === row.id)))) list.push([tr(`Nadie tiene «${plain(course)}», que está en tu ruta.`, `Nobody has “${plain(course)}”, which is in your track.`), '#assign', tr('Asignarlo', 'Assign it')]);
    return list;
}
/** Lo que pasó en un trimestre: cursos asignados y terminados, personas que terminaron algo, nota y entregas. */
export function quarterFacts(org, value) {
    const [from, to] = quarterDays(value);
    return activityIn(org, from, to);
}
export function planView(org, today = schoolToday()) {
    const now = quarterOf(today);
    quarter ||= now;
    const four = [0, 1, 2, 3].map((step) => shift(now, step));
    const shown = [...new Set([...org.goals.map((row) => row.quarter), ...four])].sort();
    const year = shown.map((value) => { const goals = org.goals.filter((row) => row.quarter === value); return `<li><h3>${quarterName(value)}</h3>${goals.length ? `<ul>${goals.map((row) => `<li><label><input type="checkbox" data-grow-goal="${esc(row.id)}"${row.doneAt ? ' checked' : ''}> <span>${esc(row.title)}</span></label>${drop('data-grow-goal-delete', row.id, row.title)}</li>`).join('')}</ul>` : `<p class="muted">${tr('Sin metas', 'No goals')}</p>`}</li>`; }).join('');
    const facts = quarterFacts(org, quarter);
    const advice = suggestions(org, today);
    const next = org.seasonOn ? addDays(org.seasonOn, 365).toLocaleDateString('en-CA') : '';
    return `<div class="dir-split is-even"><div>${box('grow-goals', tr('Metas por trimestre', 'Goals by quarter'), `<ol class="grow-year">${year}</ol>
            <form id="org-goal" class="notice-form" novalidate>${field('goal-title', tr('Meta nueva', 'New goal'), `<input id="goal-title" name="title" type="text" maxlength="160" placeholder="${tr('Por ejemplo: todo el personal nuevo con su curso terminado', 'For example: all new staff with their course finished')}">`)}
            ${field('goal-quarter', tr('Para cuándo', 'By when'), `<select id="goal-quarter" name="quarter">${four.map((value) => option(value, quarterName(value), now)).join('')}</select>`)}${actions(tr('Agregar meta', 'Add goal'), 'org-goal-status')}</form>`)}</div>
        <div>${box('grow-ideas', tr('Sugerencias para tu equipo', 'Suggestions for your team'), advice.length ? `<ul class="grow-ideas">${advice.map(([text, href, words]) => `<li><p>${esc(text)}</p><a class="dir-more" href="${href}">${words}</a></li>`).join('')}</ul>` : none(tr('Hoy no hay nada que cambiar.', 'There’s nothing to change today.')), { hint: tr('Salen del avance y las notas de tu equipo.', 'They come from your team’s progress and grades.') })}
        ${box('grow-remind', tr('Recordatorios automáticos', 'Automatic reminders'), `<label class="profile-check"><input type="checkbox" data-grow-remind${org.autoRemind ? ' checked' : ''}> <span>${tr('Recordarle a cada persona sus cursos pendientes', 'Remind each person about their pending courses')}</span></label>`, { hint: tr('Un aviso en su campus 7 días y 1 día antes de la fecha límite, y después una vez por semana durante un mes.', 'A notice in their campus 7 days and 1 day before the due date, then once a week for a month.') })}
        ${box('grow-quarter', tr('Resumen del trimestre', 'Quarterly summary'), `${field('quarter-pick', tr('Trimestre', 'Quarter'), `<select id="quarter-pick">${[0, -1, -2, -3].map((step) => shift(now, step)).map((value) => option(value, quarterName(value), quarter)).join('')}</select>`)}
            <dl class="grow-facts">${factRows(facts).map(([value, text]) => `<div><dt>${text}</dt><dd>${value}</dd></div>`).join('')}</dl><button class="btn btn-outline" type="button" data-grow-file="quarter">${tr('Descargar resumen en PDF', 'Download summary as PDF')}</button>`)}
        ${box('grow-season', tr('Temporada siguiente', 'Next season'), `<form id="org-next" class="notice-form" novalidate>${field('next-day', tr('¿Cuándo empieza?', 'When does it start?'), `<input id="next-day" name="day" type="date" value="${next > today ? next : ''}">`)}${actions(tr('Preparar la temporada', 'Set up the season'), 'org-next-status')}</form>
            ${org.former.length ? `<p>${tr(`${count(org.former.length, 'persona estuvo', 'personas estuvieron')} antes en tu equipo.`, `${count(org.former.length, '', '', 'person was', 'people were')} on your team before.`)}</p><button class="btn btn-outline" type="button" data-grow-former>${tr('Volver a invitar', 'Invite again')}</button>` : ''}`, { hint: tr('Las fechas de los cursos y de la lista se corren los mismos días y la lista queda sin marcar. Los puestos, el avance y los certificados no cambian.', 'Course and checklist dates move by the same number of days and the checklist is cleared. Positions, progress and certificates don’t change.') })}</div></div>`;
}
const factRows = (facts) => [[facts.assigned, tr('cursos asignados', 'courses assigned')], [facts.finished, tr('cursos terminados', 'courses finished')], [facts.people, tr('personas que terminaron algún curso', 'people who finished a course')], [facts.average === null ? '—' : `${facts.average} / 100`, tr('nota promedio de lo terminado', 'average grade of finished courses')]];

// ---------- Manuales ----------

export function manualsView({ manuals, track, members }) {
    const students = studentsOf(members);
    const list = manuals.length ? `<ul class="notice-list">${manuals.map((row) => { const read = students.filter((member) => row.readers.includes(member.id)); const course = track.find((item) => item.id === row.course); return `<li><div class="notice-head"><h3><a href="${esc(row.url)}" target="_blank" rel="noopener noreferrer">${esc(row.title)}</a></h3></div>${course ? `<small>${tr('Va con el curso', 'Goes with the course')} ${titleOf(course)}</small>` : ''}
        <details class="notice-read"><summary><span>${tr(`${read.length} de ${students.length} lo leyeron`, `${read.length} of ${students.length} have read it`)}</span></summary><ul>${students.filter((member) => !read.includes(member)).map((member) => `<li>${tr('Falta', 'Pending')}: ${esc(member.name)}</li>`).join('')}</ul></details>${drop('data-grow-manual', row.id, row.title)}</li>`; }).join('')}</ul>` : none(tr('Todavía no hay manuales. Agrega el enlace del primero.', 'There are no handbooks yet. Add the link to the first one.'));
    return `<div class="dir-split is-even"><div>${box('grow-manuals', tr('Manuales y procedimientos', 'Handbooks and procedures'), list)}</div><div>${box('grow-manual-form', tr('Agregar un manual', 'Add a handbook'), `<form id="org-manual" class="notice-form" novalidate>
        ${field('manual-title', tr('Nombre', 'Name'), '<input id="manual-title" name="title" type="text" maxlength="120">')}
        ${field('manual-url', tr('Enlace', 'Link'), '<input id="manual-url" name="url" type="url" maxlength="500" placeholder="https://">', tr('De Google Drive, Dropbox o tu sitio. Revisa que tu equipo pueda abrirlo.', 'From Google Drive, Dropbox or your site. Check that your team can open it.'))}
        ${field('manual-course', tr('Curso con el que va (opcional)', 'Course it goes with (optional)'), `<select id="manual-course" name="course">${option('', tr('Ninguno', 'None'), '')}${track.map((row) => option(row.id, plain(row), '')).join('')}</select>`)}${actions(tr('Agregar', 'Add'), 'org-manual-status')}</form>`)}</div></div>`;
}
/** Los manuales para quien pertenece al equipo, con «Ya lo leí»; y su último día, si tiene. */
export function ownManuals({ manuals = [], track, endsOn }) {
    const last = endsOn ? `<p class="campus-box org-closed" role="status">${tr(`Tu último día en este equipo es el ${day(endsOn)}. Conservas tu cuenta y tus certificados.`, `Your last day on this team is ${day(endsOn)}. You keep your account and certificates.`)}</p>` : '';
    return last + (manuals.length ? box('team-manuals', tr('Manuales de tu campamento', 'Your camp’s handbooks'), `<ul class="notice-list">${manuals.map((row) => { const course = track.find((item) => item.id === row.course); return `<li><div class="notice-head"><h3><a href="${esc(row.url)}" target="_blank" rel="noopener noreferrer">${esc(row.title)}</a></h3>${row.read ? pill('done', tr('Leído', 'Read')) : ''}</div>${course ? `<small>${tr('Va con el curso', 'Goes with the course')} ${titleOf(course)}</small>` : ''}${row.read ? '' : `<button class="btn btn-outline btn-small" type="button" data-grow-read="${esc(row.id)}">${tr('Ya lo leí', 'I’ve read it')}<span class="sr-only">: ${esc(row.title)}</span></button>`}</li>`; }).join('')}</ul>`) : '');
}

// ---------- Competencias e impacto ----------

/** Cómo está una persona en un curso: cubierto, por reforzar, toca repasar, en curso, sin empezar o sin asignar. */
export function skillOf(member, course, positions, today = schoolToday()) {
    const row = member.courses.find((item) => item.course === course);
    if (!row) return { state: 'none', grade: null };
    const again = refreshOn(row, positions.find((item) => item.id === member.position)?.months);
    const weak = row.topics.length || (row.grade !== null && row.grade < REVIEW_BELOW);
    return { state: row.state !== 'finished' ? row.state : again && again <= today ? 'again' : weak ? 'weak' : 'covered', grade: row.grade, again, topics: row.topics };
}
const SKILLS = { covered: ['done', () => tr('Cubierta', 'Covered')], weak: ['soon', () => tr('Por reforzar', 'To review')], again: ['late', () => tr('Toca repasar', 'Refresher due')], started: ['going', () => tr('En curso', 'In progress')], new: ['quiet', () => tr('Sin empezar', 'Not started')], none: ['quiet', () => '—'] };
const inside = (members, value) => studentsOf(members).filter((row) => !value || row.position === value || row.site === value);
const named = ({ positions, sites }, id) => [...positions, ...sites].find((row) => row.id === id)?.name ?? '';

export function skillsView(org) {
    const { track, members, positions, sites } = org;
    if (!named(org, only)) only = '';
    const people = inside(members, only);
    const cell = (skill) => { const [tone, text] = SKILLS[skill.state]; return skill.state === 'none' ? '<td class="is-none">—</td>' : `<td>${pill(tone, text())}${skill.grade === null ? '' : `<small>${skill.grade} / 100</small>`}${skill.again ? `<small>${tr('repaso', 'refresher')}: ${short(skill.again)}</small>` : ''}</td>`; };
    const total = (course) => { const list = people.map((row) => skillOf(row, course.id, positions)).filter((row) => row.state !== 'none'); return `<td>${list.length ? tr(`${list.filter((row) => row.state === 'covered').length} de ${list.length}`, `${list.filter((row) => row.state === 'covered').length} of ${list.length}`) : '—'}</td>`; };
    const groups = positions.length || sites.length ? field('skill-only', tr('Ver', 'Show'), `<select id="skill-only">${option('', tr('Todo el equipo', 'The whole team'), only)}${positions.length ? `<optgroup label="${tr('Puestos', 'Positions')}">${positions.map((row) => option(row.id, row.name, only)).join('')}</optgroup>` : ''}${sites.length ? `<optgroup label="${tr('Sedes y áreas', 'Sites and departments')}">${sites.map((row) => option(row.id, row.name, only)).join('')}</optgroup>` : ''}</select>`) : '';
    const table = people.length && track.length ? `<div class="dir-scroll"><table class="dir-table"><thead><tr><th scope="col">${tr('Persona', 'Person')}</th>${track.map((course) => `<th scope="col">${titleOf(course)}</th>`).join('')}</tr></thead><tbody>${people.map((row) => `<tr><th scope="row">${face(row.name, 'small')} <a href="#students/${encodeURIComponent(row.id)}">${esc(row.name)}</a><small>${esc([named(org, row.position), named(org, row.site)].filter(Boolean).join(' · '))}</small></th>${track.map((course) => cell(skillOf(row, course.id, positions))).join('')}</tr>`).join('')}</tbody><tfoot><tr><th scope="row">${tr('Cubierta', 'Covered')}</th>${track.map(total).join('')}</tr></tfoot></table></div>` : none(tr('Aquí se verá qué cubre cada persona cuando tu equipo tenga cursos.', 'You’ll see what each person covers here once your team has courses.'));
    const impact = impactOf(org);
    return box('grow-skills', tr('Competencias por persona', 'Skills by person'), `${groups}${table}<p class="grow-links"><button class="btn btn-outline" type="button" data-grow-file="skills-pdf">${tr('Descargar PDF', 'Download PDF')}</button><button class="btn btn-outline" type="button" data-grow-file="skills-csv">${tr('Descargar CSV', 'Download CSV')}</button></p>`, { hint: tr(`«Cubierta»: terminó el curso con ${REVIEW_BELOW} o más y sin temas por reforzar. Mide el curso, no el trabajo en el campamento.`, `“Covered”: they finished the course with ${REVIEW_BELOW} or more and no topics to review. It measures the course, not their work at camp.`) })
        + box('grow-impact', tr('Resumen para tu junta o donantes', 'Summary for your board or donors'), `<dl class="grow-facts">${impact.map(([value, text]) => `<div><dt>${text}</dt><dd>${value}</dd></div>`).join('')}</dl><button class="btn btn-primary" type="button" data-grow-file="impact">${tr('Descargar resumen en PDF', 'Download summary as PDF')}</button>`, { hint: tr('Solo totales: no lleva nombres ni notas de nadie.', 'Totals only: it includes no names or individual grades.') });
}
/** Los totales de siempre, también de quienes ya salieron. Sin nombres. */
export function impactOf({ members, records, courses: _, ...org }) {
    const rows = [...studentsOf(members).flatMap((member) => member.courses.map((row) => ({ ...row, who: member.id }))), ...records.map((row) => ({ ...row, who: row.person }))];
    const finished = [...new Map(rows.filter((row) => row.state === 'finished').map((row) => [`${row.who}/${row.course}`, row])).values()];
    const back = studentsOf(members).filter((row) => row.returning).length;
    return [[new Set(rows.map((row) => row.who)).size, tr('personas en formación', 'people in training')], [finished.length, tr('cursos terminados con certificado', 'courses finished with a certificate')], [rows.reduce((sum, row) => sum + row.done, 0), tr('clases vistas', 'lessons watched')], [org.track.length, tr('cursos en la ruta', 'courses in the track')], [back, tr('personas que regresaron al equipo', 'people who returned to the team')]];
}

// ---------- Archivos ----------

const paper = (org, title, extra) => ({ footer: FOOTER, title, kicker: tr('Organizaciones', 'Organizations'), facts: [[tr('Organización', 'Organization'), org.name], [tr('Fecha', 'Date'), day(new Date())], ...(extra.facts ?? [])], summary: extra.summary, columns: extra.columns, rows: extra.rows, notes: [...(extra.notes ?? []), DISCLAIMER()] });
const two = (left, right) => [{ label: left, width: .6 }, { label: right, width: .4 }];
export function skillRows(org) {
    return inside(org.members, only).flatMap((member) => org.track.map((course) => ({ member, course, skill: skillOf(member, course.id, org.positions) })).filter(({ skill }) => skill.state !== 'none'))
        .map(({ member, course, skill }) => [member.name, named(org, member.position), named(org, member.site), plain(course), SKILLS[skill.state][1](), skill.grade ?? '', skill.again ?? '']);
}
const SKILL_NAMES = () => [tr('Persona', 'Person'), tr('Puesto', 'Position'), tr('Sede', 'Site'), tr('Curso', 'Course'), tr('Competencia', 'Skill'), tr('Nota', 'Grade'), tr('Repaso', 'Refresher')];
export function papers(org, kind) {
    if (kind === 'impact') { const list = impactOf(org); return paper(org, tr('Resumen de formación', 'Training summary'), { summary: list.slice(0, 3).map(([value, text]) => [String(value), text]), columns: two(tr('Medida', 'Measure'), tr('Total', 'Total')), rows: [...list.map(([value, text]) => [text, String(value)]), ...org.track.map((course) => [plain(course), tr(`${studentsOf(org.members).filter((row) => row.courses.some((own) => own.course === course.id && own.state === 'finished')).length} lo terminaron`, `${studentsOf(org.members).filter((row) => row.courses.some((own) => own.course === course.id && own.state === 'finished')).length} finished it`)])] }); }
    if (kind === 'quarter') { const list = factRows(quarterFacts(org, quarter)); return paper(org, `${tr('Resumen', 'Summary')}: ${quarterName(quarter)}`, { summary: list.slice(0, 3).map(([value, text]) => [String(value), text]), columns: two(tr('Meta o medida', 'Goal or measure'), tr('Estado', 'Status')), rows: [...list.map(([value, text]) => [text, String(value)]), ...org.goals.filter((row) => row.quarter === quarter).map((row) => [row.title, row.doneAt ? tr('Lograda', 'Done') : tr('Pendiente', 'Pending')])] }); }
    const rows = skillRows(org);
    const covered = rows.filter((row) => row[4] === SKILLS.covered[1]()).length;
    const widths = [.19, .14, .11, .24, .14, .07, .11];
    return paper(org, tr('Informe de competencias', 'Skills report'), { facts: only ? [[tr('Grupo', 'Group'), named(org, only)]] : [], summary: [[String(inside(org.members, only).length), tr('personas', 'people')], [`${covered} / ${rows.length}`, tr('competencias cubiertas', 'skills covered')]], columns: SKILL_NAMES().map((label, index) => ({ label, width: widths[index] })), rows: rows.map((row) => row.map(String)) });
}

// ---------- La encuesta del piloto ----------

const CLOSING = 21; // la de cierre aparece en las últimas tres semanas
export function surveyDue({ plan, surveys = [], endsAt }, now = Date.now()) {
    const has = (moment) => surveys.some((row) => row.moment === moment);
    if (plan !== 'pilot') return null;
    if (!has('start')) return 'start';
    return !has('end') && endsAt && new Date(endsAt) - now <= CLOSING * 864e5 ? 'end' : null;
}
export function surveyBox(org) {
    const moment = surveyDue(org);
    if (!moment) return '';
    const score = (name, text) => `<fieldset class="grow-score"><legend>${text}</legend>${[1, 2, 3, 4, 5].map((value) => `<label><input type="radio" name="${name}" value="${value}"> <span>${value}</span></label>`).join('')}</fieldset>`;
    const end = moment === 'end';
    return box('grow-survey', end ? tr('¿Cómo les fue con el piloto?', 'How did the pilot go?') : tr('Antes de empezar: una pregunta', 'Before you start: one question'), `<form id="org-survey" class="notice-form" data-moment="${moment}" novalidate>
        ${field('survey-hours', tr('¿Cuántas horas al mes les toma coordinar la formación?', 'How many hours a month does coordinating training take?'), '<input id="survey-hours" name="hours" type="number" min="0" max="400" inputmode="numeric">')}
        ${end ? `${score('reports', tr('¿Qué tan útiles son los reportes? (1 poco, 5 mucho)', 'How useful are the reports? (1 not much, 5 very)'))}${score('satisfaction', tr('¿Qué tan bien les funcionó Solara? (1 mal, 5 muy bien)', 'How well did Solara work for you? (1 badly, 5 very well)'))}
        ${field('survey-renew', tr('¿Quieren seguir?', 'Would you like to continue?'), `<select id="survey-renew" name="renew">${option('', tr('Elige', 'Choose'), '')}${option('yes', tr('Sí', 'Yes'), '')}${option('maybe', tr('Todavía no sabemos', 'We don’t know yet'), '')}${option('no', 'No', '')}</select>`)}
        ${field('survey-comment', tr('¿Qué cambiarían? (opcional)', 'What would you change? (optional)'), '<textarea id="survey-comment" name="comment" rows="3" maxlength="1000"></textarea>')}` : ''}${actions(tr('Enviar', 'Send'), 'org-survey-status')}</form>`,
    { hint: end ? tr('Sus respuestas las lee solo el equipo de Solara.', 'Only the Solara team reads your answers.') : tr('Al final volvemos a preguntarlo para ver si Solara les ahorró tiempo.', 'We’ll ask again at the end to see whether Solara saved you time.') });
}

// ---------- Acciones ----------

export const GROWTH_FORMS = '#org-position, #org-site, #org-goal, #org-manual, #org-next, #org-survey';
const enc = encodeURIComponent;

/** Atiende uno de los formularios de arriba. `kit`: { api, path, save } de campus-organization.js; `save` avisa, vuelve a pedir los datos y muestra el error. */
export async function growthSubmit(form, button, org, { api, path, save }) {
    const { elements } = form;
    const status = `${form.id}-status`;
    const need = (node, text) => { $(status).textContent = text; node.focus(); };
    const send = (method, rest, body, done, words = tr('Guardando…', 'Saving…')) => save(button, words, () => api(method, path(rest), body), done, status);
    if (form.id === 'org-position') {
        if (elements.name.value.trim().length < 2) return need(elements.name, tr('Escribe el nombre del puesto.', 'Enter the position name.'));
        const courses = [...form.querySelectorAll('[name="course"]:checked')].map((input) => ({ course: input.value, who: elements[`who-${input.value}`].value }));
        const { position } = form.dataset;
        return send(position ? 'PUT' : 'POST', position ? `/positions/${enc(position)}` : '/positions', { name: elements.name.value, months: elements.months.value || null, courses }, (answer) => { editing = null; return answer.assigned ? tr(`Puesto guardado. ${count(answer.assigned, 'curso asignado', 'cursos asignados')}.`, `Position saved. ${count(answer.assigned, '', '', 'course assigned', 'courses assigned')}.`) : tr('Puesto guardado.', 'Position saved.'); });
    }
    if (form.id === 'org-site') return elements.name.value.trim().length < 2 ? need(elements.name, tr('Escribe el nombre de la sede o área.', 'Enter the name of the site or department.')) : send('POST', '/sites', { name: elements.name.value }, tr('Agregada.', 'Added.'));
    if (form.id === 'org-goal') return elements.title.value.trim().length < 3 ? need(elements.title, tr('Escribe la meta.', 'Write the goal.')) : send('POST', '/goals', { title: elements.title.value, quarter: elements.quarter.value }, tr('Meta agregada.', 'Goal added.'));
    if (form.id === 'org-manual') {
        if (elements.title.value.trim().length < 3) return need(elements.title, tr('Escribe el nombre del manual.', 'Enter the handbook’s name.'));
        if (!/^https:\/\/\S+\.\S+/.test(elements.url.value.trim())) return need(elements.url, tr('Escribe el enlace completo; empieza con https://.', 'Enter the full link; it starts with https://.'));
        return send('POST', '/manuals', { title: elements.title.value, url: elements.url.value.trim(), course: elements.course.value || null }, tr('Manual agregado. Tu equipo ya lo ve en su inicio.', 'Handbook added. Your team can see it on their home page.'));
    }
    if (form.id === 'org-next') {
        if (!elements.day.value) return need(elements.day, tr('Elige el día en que empieza.', 'Choose the day it starts.'));
        if (!await ask({ title: tr('¿Preparar la temporada siguiente?', 'Set up the next season?'), text: tr('Se corren las fechas de los cursos y de la lista, y la lista queda sin marcar para todo el equipo. No se puede deshacer.', 'Course and checklist dates will move, and the checklist will be cleared for the whole team. This can’t be undone.'), options: [{ value: true, label: tr('Preparar la temporada', 'Set up the season') }] })) return;
        return send('POST', '/next-season', { season_on: elements.day.value }, tr('Temporada lista. Revisa las fechas de tus cursos.', 'Season ready. Check your course dates.'));
    }
    const { moment } = form.dataset;
    if (elements.hours.value === '') return need(elements.hours, tr('Escribe las horas; si no lo sabes, un aproximado.', 'Enter the hours; a rough number is fine.'));
    if (moment === 'end' && !(elements.reports.value && elements.satisfaction.value && elements.renew.value)) return need(elements.renew, tr('Responde las tres preguntas.', 'Answer all three questions.'));
    return send('POST', '/surveys', { moment, hours: elements.hours.value, ...(moment === 'end' ? { reports: elements.reports.value, satisfaction: elements.satisfaction.value, renew: elements.renew.value, comment: elements.comment.value } : {}) }, tr('Gracias. Ya la recibimos.', 'Thank you. We’ve received it.'));
}

const FILES = { impact: () => tr('resumen', 'summary'), quarter: () => tr('trimestre', 'quarter'), 'skills-pdf': () => tr('competencias', 'skills'), 'skills-csv': () => tr('competencias', 'skills') };
/** Atiende un botón de estas secciones; dice si era suyo. */
export async function growthClick(button, org, { api, path, act, paint, toast }) {
    const set = button.dataset;
    if ('growEdit' in set) { editing = set.growEdit || null; paint(); $('position-name')?.focus(); return true; }
    const remove = async (rest, title, text, focus) => { if (await ask({ title, text, options: [{ value: true, label: tr('Borrar', 'Delete'), tone: 'danger' }] })) await act(button, tr('Borrando…', 'Deleting…'), () => api('DELETE', path(rest)), tr('Borrado.', 'Deleted.'), focus); return true; };
    if ('growPosition' in set) return remove(`/positions/${enc(set.growPosition)}`, tr('¿Borrar este puesto?', 'Delete this position?'), tr('Quienes lo tienen se quedan sin puesto. Conservan sus cursos y su avance.', 'People who hold it will have no position. They keep their courses and progress.'), 'grow-positions');
    if ('growSite' in set) return remove(`/sites/${enc(set.growSite)}`, tr('¿Borrar esta sede?', 'Delete this site?'), tr('Su gente sigue en el equipo, sin sede.', 'Its people stay on the team, with no site.'), 'grow-sites');
    if ('growGoalDelete' in set) return remove(`/goals/${enc(set.growGoalDelete)}`, tr('¿Borrar esta meta?', 'Delete this goal?'), '', 'grow-goals');
    if ('growManual' in set) return remove(`/manuals/${enc(set.growManual)}`, tr('¿Borrar este manual?', 'Delete this handbook?'), tr('Tu equipo deja de verlo y se borra quién lo leyó. El archivo original no cambia.', 'Your team will no longer see it, and who read it is deleted. The original file doesn’t change.'), 'grow-manuals');
    if ('growRead' in set) { await act(button, tr('Guardando…', 'Saving…'), () => api('PUT', path(`/manuals/${enc(set.growRead)}/read`), {}), '', 'team-manuals'); return true; }
    if ('growFormer' in set) {
        if (await ask({ title: tr(`¿Invitar a ${count(org.former.length, 'persona', 'personas')}?`, `Invite ${count(org.former.length, '', '', 'person', 'people')}?`), text: tr('Les llega un correo con la invitación. Cada quien ocupa un asiento cuando entra.', 'They get an email with the invitation. Each person takes a seat when they join.'), options: [{ value: true, label: tr('Invitar', 'Invite') }] })) await act(button, tr('Invitando…', 'Inviting…'), async () => { for (let from = 0; from < org.former.length; from += 20) await api('POST', path('/invitations'), { emails: org.former.slice(from, from + 20).map((row) => row.email), role: 'staff' }); }, tr('Invitaciones creadas. Míralas en «Equipo e invitaciones».', 'Invitations created. See them under “Team and invitations”.'), 'grow-season');
        return true;
    }
    if (!('growFile' in set)) return false;
    const name = `solara-${FILES[set.growFile]()}-${schoolToday()}`;
    if (set.growFile === 'skills-csv') { const names = SKILL_NAMES(); saveFile(new Blob([toCsv(skillRows(org).map((row) => Object.fromEntries(names.map((key, index) => [key, row[index]]))), names)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`); toast(tr('Archivo descargado.', 'File downloaded.'), { tone: 'done' }); return true; }
    await making(button, pdfText(), () => downloadStatement(papers(org, set.growFile), `${name}.pdf`, toast), toast);
    return true;
}
/** Atiende un cambio (puesto, sede, último día, meta, recordatorios, filtros); dice si era suyo. */
export function growthChange(target, org, { api, path, paint, change }) {
    if (target.id === 'skill-only') { only = target.value; paint(); $('skill-only').focus(); return true; }
    if (target.id === 'quarter-pick') { quarter = target.value; paint(); $('quarter-pick').focus(); return true; }
    if ('growGoal' in target.dataset) { change(target, () => api('PUT', path(`/goals/${enc(target.dataset.growGoal)}`), { done: target.checked })); return true; }
    if ('growRemind' in target.dataset) { change(target, () => api('PUT', path('/auto-remind'), { on: target.checked }), target.checked ? tr('Recordatorios encendidos.', 'Reminders on.') : tr('Recordatorios apagados.', 'Reminders off.')); return true; }
    const { place } = target.dataset;
    if (!place) return false;
    const { growPerson: person } = target.closest('[data-grow-person]').dataset;
    change(target, () => api('PUT', path('/places'), { people: [person], column: place, value: target.value || null }), (answer) => (answer.assigned ? tr(`Guardado. ${count(answer.assigned, 'curso asignado', 'cursos asignados')}.`, `Saved. ${count(answer.assigned, '', '', 'course assigned', 'courses assigned')}.`) : tr('Guardado.', 'Saved.')));
    return true;
}
