// Lo que quien dirige planea para su equipo: manuales (#handbooks) y competencias e
// impacto (#skills); y la encuesta del piloto en su inicio. Aquí se dibuja y se atiende cada formulario; pedir los datos otra vez y volver a
// dibujar lo hace campus-organization.js, que pasa `run`.
import { $, tr, esc } from './ui.js';
import { ask } from './ask.js';
import { addDays, count, day, making, pdfText } from './campus-kit.js';
import { schoolToday } from './course-sale.js';
import { toCsv } from './csv.js';
import { saveFile } from './save-file.js';
import { box, face, more, none } from './campus-team-kit.js';
import { REVIEW_BELOW, pill, titleOf } from './campus-training.js';
import { studentsOf } from './campus-direction.js';
import { groupsOf, smallDialog } from './campus-team-life.js';
import { backend } from './data.js';
import { LIMITS } from './coursework-rules.js';
import { MANUAL_TYPES } from './team-rules.js';
import { DISCLAIMER, FOOTER } from './campus-report.js';
import { downloadStatement } from './campus-papers.js';

const plain = (row) => tr(row.titleEs, row.titleEn || row.titleEs);
const field = (id, label, control, hint = '') => `<div class="profile-field"><label for="${id}">${label}</label>${control}${hint ? `<p class="profile-hint">${hint}</p>` : ''}</div>`;
const option = (value, text, chosen) => `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${esc(text)}</option>`;
const actions = (text, id, extra = '') => `<div class="profile-actions"><button class="btn btn-primary" type="submit">${text}</button>${extra}<p class="profile-status" id="${id}" role="status"></p></div>`;
const drop = (attr, id, about) => `<button class="campus-link-btn" type="button" ${attr}="${esc(id)}">${tr('Borrar', 'Delete')}<span class="sr-only">: ${esc(about)}</span></button>`;

let only = ''; // el grupo elegido en «Competencias»

// ---------- Lo que sirve en otras secciones ----------

/** En «Asignaciones»: los avisos de los cursos pendientes, según su fecha de fin. */
export const remindBox = (org) => box('grow-remind', tr('Recordatorios automáticos', 'Automatic reminders'), `<label class="profile-check"><input type="checkbox" data-grow-remind${org.autoRemind ? ' checked' : ''}> <span>${tr('Recordarle a cada persona sus cursos pendientes', 'Remind each person about their pending courses')}</span></label>`, { hint: tr('Un aviso en su campus 7 días y 1 día antes de la fecha de fin, y después una vez por semana durante un mes.', 'A notice in their campus 7 days and 1 day before the end date, then once a week for a month.') });
/** En «Calendario del equipo»: correr las fechas a la temporada siguiente. */
export function nextSeasonBox(org, today = schoolToday()) {
    const next = org.seasonOn ? addDays(org.seasonOn, 365).toLocaleDateString('en-CA') : '';
    return box('grow-season', tr('Temporada siguiente', 'Next season'), `<form id="org-next" class="notice-form" novalidate>${field('next-day', tr('¿Cuándo empieza?', 'When does it start?'), `<input id="next-day" name="day" type="date" value="${next > today ? next : ''}">`)}${actions(tr('Preparar la temporada', 'Set up the season'), 'org-next-status')}</form>`, { hint: tr('Las fechas de los cursos y del calendario se corren los mismos días y las tareas quedan sin marcar. El avance y los certificados no cambian.', 'Course and calendar dates move by the same number of days and tasks are cleared. Progress and certificates don’t change.') });
}
/** En «Equipo e invitaciones»: quienes ya estuvieron en el equipo. */
export const formerBox = (org) => (org.former.length ? box('grow-former', tr('Quienes ya estuvieron en tu equipo', 'People who were on your team before'), `<p>${tr(`${count(org.former.length, 'persona estuvo', 'personas estuvieron')} antes en tu equipo.`, `${count(org.former.length, '', '', 'person was', 'people were')} on your team before.`)}</p><button class="btn btn-outline" type="button" data-grow-former>${tr('Volver a invitar', 'Invite again')}</button>`) : '');

// ---------- Manuales ----------

const sizeText = (size) => (size < 1048576 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1048576).toFixed(1)} MB`);
const typeOf = (name) => (/\.pdf$/i.test(name) ? 'PDF' : 'Word');
// Lo subido se descarga; un enlace de antes se abre en otra pestaña.
const manualLink = (row, text, kind = '') => `<a${kind} href="${esc(row.url)}" ${row.file ? `download="${esc(row.file.name)}"` : 'target="_blank" rel="noopener noreferrer"'}>${text}</a>`;
const manualFacts = (row) => (row.file ? `${typeOf(row.file.name)} · ${sizeText(row.file.size)}` : tr('Enlace', 'Link'));

// La primera hoja de un PDF, con el lector del navegador; al tocarla se abre completo. Word no se puede ver sin descargarlo, y hay
// navegadores (los de teléfono, sobre todo) que no muestran un PDF dentro de una página: ahí queda solo la descarga.
const seen = (row) => row.file && typeOf(row.file.name) === 'PDF' && navigator.pdfViewerEnabled !== false;
const viewUrl = (row, look) => `${esc(row.url)}${row.url.startsWith('blob:') ? '' : '?view=1'}#${look}`;
const preview = (row) => (!seen(row) ? '' : `<div class="manual-preview"><iframe src="${viewUrl(row, 'toolbar=0&amp;navpanes=0&amp;scrollbar=0&amp;view=FitH')}" title="${tr('Vista previa', 'Preview')}: ${esc(row.title)}" loading="lazy" tabindex="-1" inert></iframe>
        <button type="button" data-grow-view="${esc(row.id)}"><span>${tr('Ver completo', 'View full')}<span class="sr-only">: ${esc(row.title)}</span></span></button></div>`);
function openManual(row) {
    const dialog = document.createElement('dialog');
    dialog.className = 'keys-dialog manual-dialog';
    dialog.setAttribute('aria-labelledby', 'manual-view-title');
    dialog.innerHTML = `<div class="section-dialog-head"><h2 id="manual-view-title">${esc(row.title)}</h2>${manualLink(row, tr('Descargar', 'Download'), ' class="btn btn-outline btn-small"')}<button class="icon-btn" type="button" data-close aria-label="${tr('Cerrar', 'Close')}">✕</button></div>
        <iframe src="${viewUrl(row, 'navpanes=0&amp;view=FitH')}" title="${esc(row.title)}"></iframe>`;
    dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target.closest('[data-close]')) dialog.close(); });
    dialog.addEventListener('keydown', (event) => event.stopPropagation());
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
}

export function manualsView({ manuals, members }) {
    const students = studentsOf(members);
    const readers = (row) => { const missing = students.filter((member) => !row.readers.includes(member.id)); return `<details class="notice-read"><summary><span>${tr(`${students.length - missing.length} de ${students.length} lo leyeron`, `${students.length - missing.length} of ${students.length} have read it`)}</span></summary>${missing.length ? `<ul>${missing.map((member) => `<li>${tr('Falta', 'Pending')}: ${esc(member.name)}</li>`).join('')}</ul>` : ''}</details>`; };
    const link = (attr, id, text, about) => `<button class="campus-link-btn" type="button" ${attr}="${esc(id)}">${text}<span class="sr-only">: ${esc(about)}</span></button>`;
    const list = manuals.length ? `<ul class="notice-list">${manuals.map((row) => `<li data-manual="${esc(row.id)}"${seen(row) ? ' class="has-preview"' : ''}>${preview(row)}<div class="notice-head"><h3>${manualLink(row, esc(row.title))}</h3>${row.published ? pill('done', tr('Publicado', 'Published')) : pill('soon', tr('Programado', 'Scheduled'))}</div>
        <small>${manualFacts(row)}${row.publishOn ? ` · ${row.published ? tr('publicado el', 'published') : tr('se publica el', 'goes live')} ${day(row.publishOn)}` : ''}</small>${row.published ? readers(row) : `<p>${tr('Tu equipo todavía no lo ve.', 'Your team can’t see it yet.')}</p>`}
        <p class="grow-links">${row.published ? '' : link('data-grow-publish', row.id, tr('Publicar ahora', 'Publish now'), row.title) + link('data-grow-later', row.id, tr('Cambiar la fecha', 'Change the date'), row.title)}${drop('data-grow-manual', row.id, row.title)}</p></li>`).join('')}</ul>` : none(tr('Todavía no hay manuales. Sube el primero en PDF o en Word.', 'There are no handbooks yet. Upload the first one as a PDF or Word file.'));
    return `<div class="dir-split is-even"><div>${box('grow-manuals', tr('Tus manuales', 'Your handbooks'), list)}</div><div>${box('grow-manual-form', tr('Subir un manual', 'Upload a handbook'), `<form id="org-manual" class="notice-form" novalidate>
        ${field('manual-file', tr('Archivo', 'File'), `<input id="manual-file" name="file" type="file" accept="${MANUAL_TYPES.map((ext) => `.${ext}`).join(',')}">`, tr('PDF o Word, de hasta 20 MB. El PDF se puede ver sin descargarlo.', 'PDF or Word, up to 20 MB. A PDF can be viewed without downloading it.'))}
        ${field('manual-title', tr('Nombre', 'Name'), '<input id="manual-title" name="title" type="text" maxlength="120" autocomplete="off">')}
        <fieldset class="task-who"><legend>${tr('¿Cuándo se publica?', 'When does it go live?')}</legend><label><input type="radio" name="when" value="now" checked> <span>${tr('Ahora', 'Now')}</span></label><label><input type="radio" name="when" value="later"> <span>${tr('En una fecha', 'On a date')}</span></label></fieldset>
        <div id="manual-when" hidden>${field('manual-day', tr('Fecha en que se publica', 'Publication date'), `<input id="manual-day" name="day" type="date" min="${tomorrow()}">`)}</div>${actions(tr('Subir manual', 'Upload handbook'), 'org-manual-status')}</form>`)}</div></div>`;
}
const tomorrow = () => addDays(schoolToday(), 1).toLocaleDateString('en-CA');
const readButton = (row) => (row.read ? '' : `<button class="btn btn-outline btn-small" type="button" data-grow-read="${esc(row.id)}">${tr('Ya lo leí', 'I’ve read it')}<span class="sr-only">: ${esc(row.title)}</span></button>`);
const ownList = (rows, look = false) => `<ul class="notice-list">${rows.map((row) => `<li${look && seen(row) ? ' class="has-preview"' : ''}>${look ? preview(row) : ''}<div class="notice-head"><h3>${esc(row.title)}</h3>${row.read ? pill('done', tr('Leído', 'Read')) : ''}</div><small>${manualFacts(row)}${row.publishOn ? ` · ${tr('publicado el', 'published')} ${day(row.publishOn)}` : ''}</small>
        <p class="manual-actions">${manualLink(row, `${row.file ? tr('Descargar', 'Download') : tr('Abrir', 'Open')}<span class="sr-only">: ${esc(row.title)}</span>`, ' class="btn btn-primary btn-small"')}${readButton(row)}</p></li>`).join('')}</ul>`;
/** «Manuales» en el campus del estudiante: los que publicó quien dirige. */
export const teamManuals = ({ manuals = [] }) => box('team-manuals', tr('Manuales publicados', 'Published handbooks'), manuals.length ? ownList(manuals, true) : none(tr('Todavía no hay manuales. Aparecen aquí cuando los publica quien dirige tu equipo.', 'There are no handbooks yet. They appear here when your team’s director publishes them.')));
/** En su inicio: los que le falta leer; y su último día, si tiene. */
export function ownManuals({ manuals = [], endsOn }) {
    const last = endsOn ? `<p class="campus-box org-closed" role="status">${tr(`Tu último día en este equipo es el ${day(endsOn)}. Conservas tu cuenta y tus certificados.`, `Your last day on this team is ${day(endsOn)}. You keep your account and certificates.`)}</p>` : '';
    const unread = manuals.filter((row) => !row.read);
    return last + (unread.length ? box('team-manuals', tr('Manuales por leer', 'Handbooks to read'), ownList(unread), { more: more('#handbooks', tr('Ver todos', 'See all')) }) : '');
}

// ---------- Competencias e impacto ----------

/** Cómo está una persona en un curso: cubierto, por reforzar, en curso, sin empezar o sin asignar. */
export function skillOf(member, course) {
    const row = member.courses.find((item) => item.course === course);
    if (!row) return { state: 'none', grade: null };
    const weak = row.topics.length || (row.grade !== null && row.grade < REVIEW_BELOW);
    return { state: row.state !== 'finished' ? row.state  : weak ? 'weak' : 'covered', grade: row.grade, topics: row.topics };
}
const SKILLS = { covered: ['done', () => tr('Cubierta', 'Covered')], weak: ['soon', () => tr('Por reforzar', 'To review')], started: ['going', () => tr('En curso', 'In progress')], new: ['quiet', () => tr('Sin empezar', 'Not started')], none: ['quiet', () => '—'] };
const inside = (members, value) => studentsOf(members).filter((row) => !value || row.group === value);

export function skillsView(org) {
    const { track, members } = org;
    const names = groupsOf(studentsOf(members));
    if (!names.includes(only)) only = '';
    const people = inside(members, only);
    const cell = (skill) => { const [tone, text] = SKILLS[skill.state]; return skill.state === 'none' ? '<td class="is-none">—</td>' : `<td>${pill(tone, text())}${skill.grade === null ? '' : `<small>${skill.grade} / 100</small>`}</td>`; };
    const total = (course) => { const list = people.map((row) => skillOf(row, course.id)).filter((row) => row.state !== 'none'); return `<td>${list.length ? tr(`${list.filter((row) => row.state === 'covered').length} de ${list.length}`, `${list.filter((row) => row.state === 'covered').length} of ${list.length}`) : '—'}</td>`; };
    const groups = names.length ? field('skill-only', tr('Ver', 'Show'), `<select id="skill-only">${option('', tr('Todo el equipo', 'The whole team'), only)}${names.map((name) => option(name, name, only)).join('')}</select>`) : '';
    const table = people.length && track.length ? `<div class="dir-scroll"><table class="dir-table"><thead><tr><th scope="col">${tr('Persona', 'Person')}</th>${track.map((course) => `<th scope="col">${titleOf(course)}</th>`).join('')}</tr></thead><tbody>${people.map((row) => `<tr><th scope="row">${face(row.name, 'small')} <a href="#students/${encodeURIComponent(row.id)}">${esc(row.name)}</a>${row.group ? `<small>${esc(row.group)}</small>` : ''}</th>${track.map((course) => cell(skillOf(row, course.id))).join('')}</tr>`).join('')}</tbody><tfoot><tr><th scope="row">${tr('Cubierta', 'Covered')}</th>${track.map(total).join('')}</tr></tfoot></table></div>` : none(tr('Aquí se verá qué cubre cada persona cuando tu equipo tenga cursos.', 'You’ll see what each person covers here once your team has courses.'));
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
    return inside(org.members, only).flatMap((member) => org.track.map((course) => ({ member, course, skill: skillOf(member, course.id) })).filter(({ skill }) => skill.state !== 'none'))
        .map(({ member, course, skill }) => [member.name, member.group ?? '', plain(course), SKILLS[skill.state][1](), skill.grade ?? '']);
}
const SKILL_NAMES = () => [tr('Persona', 'Person'), tr('Grupo', 'Group'), tr('Curso', 'Course'), tr('Competencia', 'Skill'), tr('Nota', 'Grade')];
export function papers(org, kind) {
    if (kind === 'impact') { const list = impactOf(org); return paper(org, tr('Resumen de formación', 'Training summary'), { summary: list.slice(0, 3).map(([value, text]) => [String(value), text]), columns: two(tr('Medida', 'Measure'), tr('Total', 'Total')), rows: [...list.map(([value, text]) => [text, String(value)]), ...org.track.map((course) => [plain(course), tr(`${studentsOf(org.members).filter((row) => row.courses.some((own) => own.course === course.id && own.state === 'finished')).length} lo terminaron`, `${studentsOf(org.members).filter((row) => row.courses.some((own) => own.course === course.id && own.state === 'finished')).length} finished it`)])] }); }
    const rows = skillRows(org);
    const covered = rows.filter((row) => row[3] === SKILLS.covered[1]()).length;
    const widths = [.24, .17, .33, .17, .09];
    return paper(org, tr('Informe de competencias', 'Skills report'), { facts: only ? [[tr('Grupo', 'Group'), only]] : [], summary: [[String(inside(org.members, only).length), tr('personas', 'people')], [`${covered} / ${rows.length}`, tr('competencias cubiertas', 'skills covered')]], columns: SKILL_NAMES().map((label, index) => ({ label, width: widths[index] })), rows: rows.map((row) => row.map(String)) });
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

export const GROWTH_FORMS = '#org-manual, #org-next, #org-survey';
const enc = encodeURIComponent;
const isManual = ({ name }) => MANUAL_TYPES.includes(name.split('.').pop().toLowerCase());

/** Atiende uno de los formularios de arriba. `kit`: { api, path, save } de campus-organization.js; `save` avisa, vuelve a pedir los datos y muestra el error. */
export async function growthSubmit(form, button, org, { api, path, save }) {
    const { elements } = form;
    const status = `${form.id}-status`;
    const need = (node, text) => { $(status).textContent = text; node.focus(); };
    const send = (method, rest, body, done, words = tr('Guardando…', 'Saving…')) => save(button, words, () => api(method, path(rest), body), done, status);
    if (form.id === 'org-manual') {
        const [file] = elements.file.files;
        if (!file) return need(elements.file, tr('Elige el archivo del manual.', 'Choose the handbook file.'));
        if (!isManual(file)) return need(elements.file, tr('Sube el manual en PDF o en Word.', 'Upload the handbook as a PDF or Word file.'));
        if (file.size > LIMITS.fileSize) return need(elements.file, tr('El archivo debe pesar menos de 20 MB.', 'The file must be smaller than 20 MB.'));
        if (elements.title.value.trim().length < 3) return need(elements.title, tr('Escribe el nombre del manual.', 'Enter the handbook’s name.'));
        const day = elements.when.value === 'later' ? elements.day.value : '';
        if (elements.when.value === 'later' && !(day > schoolToday())) return need(elements.day, tr('Elige un día que todavía no haya llegado.', 'Choose a day that hasn’t passed yet.'));
        const query = new URLSearchParams({ title: elements.title.value.trim(), filename: file.name, ...(day ? { publish_on: day } : {}) });
        return save(button, tr('Subiendo…', 'Uploading…'), () => api('POST', path(`/manuals?${query}`), backend ? undefined : { title: elements.title.value.trim(), publish_on: day || null, name: file.name, size: file.size, href: URL.createObjectURL(file) }, { raw: file }), day ? tr('Manual guardado. Tu equipo lo verá ese día.', 'Handbook saved. Your team will see it that day.') : tr('Manual publicado. Tu equipo ya lo ve en «Manuales».', 'Handbook published. Your team can see it in “Handbooks”.'), status);
    }
    if (form.id === 'org-next') {
        if (!elements.day.value) return need(elements.day, tr('Elige el día en que empieza.', 'Choose the day it starts.'));
        if (!await ask({ title: tr('¿Preparar la temporada siguiente?', 'Set up the next season?'), text: tr('Se corren las fechas de los cursos y del calendario, y las tareas quedan sin marcar para todo el equipo. No se puede deshacer.', 'Course and calendar dates will move, and tasks will be cleared for the whole team. This can’t be undone.'), options: [{ value: true, label: tr('Preparar la temporada', 'Set up the season') }] })) return;
        return send('POST', '/next-season', { season_on: elements.day.value }, tr('Temporada lista. Revisa las fechas de tus cursos.', 'Season ready. Check your course dates.'));
    }
    const { moment } = form.dataset;
    if (elements.hours.value === '') return need(elements.hours, tr('Escribe las horas; si no lo sabes, un aproximado.', 'Enter the hours; a rough number is fine.'));
    if (moment === 'end' && !(elements.reports.value && elements.satisfaction.value && elements.renew.value)) return need(elements.renew, tr('Responde las tres preguntas.', 'Answer all three questions.'));
    return send('POST', '/surveys', { moment, hours: elements.hours.value, ...(moment === 'end' ? { reports: elements.reports.value, satisfaction: elements.satisfaction.value, renew: elements.renew.value, comment: elements.comment.value } : {}) }, tr('Gracias. Ya la recibimos.', 'Thank you. We’ve received it.'));
}

const FILES = { impact: () => tr('resumen', 'summary'), 'skills-pdf': () => tr('competencias', 'skills'), 'skills-csv': () => tr('competencias', 'skills') };
/** Atiende un botón de estas secciones; dice si era suyo. */
export async function growthClick(button, org, { api, path, act, paint, toast, load }) {
    const set = button.dataset;
    const remove = async (rest, title, text, focus) => { if (await ask({ title, text, options: [{ value: true, label: tr('Borrar', 'Delete'), tone: 'danger' }] })) await act(button, tr('Borrando…', 'Deleting…'), () => api('DELETE', path(rest)), tr('Borrado.', 'Deleted.'), focus); return true; };
    if ('growManual' in set) return remove(`/manuals/${enc(set.growManual)}`, tr('¿Borrar este manual?', 'Delete this handbook?'), tr('Se borra el archivo y quién lo leyó. No se puede deshacer.', 'The file and who read it are deleted. This can’t be undone.'), 'grow-manuals');
    if ('growView' in set) { openManual(org.manuals.find((row) => row.id === set.growView)); return true; }
    if ('growPublish' in set) { await act(button, tr('Publicando…', 'Publishing…'), () => api('PUT', path(`/manuals/${enc(set.growPublish)}`), { publish_on: null }), tr('Manual publicado. Tu equipo ya lo ve.', 'Handbook published. Your team can see it now.'), 'grow-manuals'); return true; }
    if ('growLater' in set) {
        const row = org.manuals.find((item) => item.id === set.growLater);
        smallDialog(esc(row.title), `<label for="manual-later">${tr('Fecha en que se publica', 'Publication date')}</label><input id="manual-later" name="date" type="date" min="${tomorrow()}" value="${esc(row.publishOn ?? '')}">`, tr('Guardar', 'Save'), async (fields) => {
            if (!(fields.date.value > schoolToday())) { fields.date.focus(); throw new Error(tr('Elige un día que todavía no haya llegado.', 'Choose a day that hasn’t passed yet.')); }
            await api('PUT', path(`/manuals/${enc(row.id)}`), { publish_on: fields.date.value });
            toast(tr('Fecha guardada.', 'Date saved.'), { tone: 'done' });
            await load();
        });
        return true;
    }
    if ('growRead' in set) { await act(button, tr('Guardando…', 'Saving…'), () => api('PUT', path(`/manuals/${enc(set.growRead)}/read`), {}), '', 'team-manuals'); return true; }
    if ('growFormer' in set) {
        if (await ask({ title: tr(`¿Invitar a ${count(org.former.length, 'persona', 'personas')}?`, `Invite ${count(org.former.length, '', '', 'person', 'people')}?`), text: tr('Les llega un correo con la invitación. Cada quien ocupa un asiento cuando entra.', 'They get an email with the invitation. Each person takes a seat when they join.'), options: [{ value: true, label: tr('Invitar', 'Invite') }] })) await act(button, tr('Invitando…', 'Inviting…'), async () => { for (let from = 0; from < org.former.length; from += 20) await api('POST', path('/invitations'), { emails: org.former.slice(from, from + 20).map((row) => row.email), role: 'staff' }); }, tr('Invitaciones creadas. Míralas en «Equipo e invitaciones».', 'Invitations created. See them under “Team and invitations”.'), 'grow-former');
        return true;
    }
    if (!('growFile' in set)) return false;
    const name = `solara-${FILES[set.growFile]()}-${schoolToday()}`;
    if (set.growFile === 'skills-csv') { const names = SKILL_NAMES(); saveFile(new Blob([toCsv(skillRows(org).map((row) => Object.fromEntries(names.map((key, index) => [key, row[index]]))), names)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`); toast(tr('Archivo descargado.', 'File downloaded.'), { tone: 'done' }); return true; }
    await making(button, pdfText(), () => downloadStatement(papers(org, set.growFile), `${name}.pdf`, toast), toast);
    return true;
}
/** Atiende un cambio (último día, recordatorios, filtros); dice si era suyo. */
export function growthChange(target, org, { api, path, paint, change }) {
    if (target.id === 'manual-file') { const title = $('manual-title'); if (target.files[0] && !title.value.trim()) title.value = target.files[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120); return true; }
    if (target.name === 'when' && target.form?.id === 'org-manual') { $('manual-when').hidden = target.value !== 'later'; return true; }
    if (target.id === 'skill-only') { only = target.value; paint(); $('skill-only').focus(); return true; }
    if ('growRemind' in target.dataset) { change(target, () => api('PUT', path('/auto-remind'), { on: target.checked }), target.checked ? tr('Recordatorios encendidos.', 'Reminders on.') : tr('Recordatorios apagados.', 'Reminders off.')); return true; }
    if (!('growEnds' in target.dataset)) return false;
    if (target.value && target.value < schoolToday()) { target.value = target.defaultValue; return true; }
    change(target, () => api('PUT', path('/places'), { people: [target.dataset.growEnds], column: 'ends', value: target.value || null }), target.value ? tr('Último día guardado.', 'Last day saved.') : tr('Sin último día.', 'No last day.'));
    return true;
}
