// Cursos → Encuestas: qué dice quien termina un curso. Promedios y comentarios, sin nombres.
import { esc, day } from '../core/format.js';
import { downloadMenu, empty, head } from '../core/html.js';
import { listUrl } from '../core/filters.js';
import { named, tr } from '../core/language.js';
import { QUESTIONS } from '../../js/completion-rules.js';

export const courseTabs = (current) => `<nav class="adm-tabs" aria-label="${tr('Partes de cursos', 'Parts of courses')}">${[['', tr('Cursos', 'Courses')], ['encuestas', tr('Encuestas', 'Surveys')]]
    .map(([ver, text]) => `<a href="${listUrl('cursos', { ver })}"${ver === current ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;

const score = (value) => `${value.toLocaleString(tr('es-CR', 'en-US'), { minimumFractionDigits: 1 })} <span class="adm-muted adm-small">${tr('de 5', 'of 5')}</span>`;
const SHORT = { clarity: tr('Clases claras', 'Clear lessons'), useful: tr('Útil', 'Useful'), recommend: tr('Lo recomienda', 'Would recommend') };

export function surveysPage({ courses, comments }) {
    return `${head(tr('Cursos y clases', 'Courses and lessons'), tr('Lo que contesta quien termina un curso. Las respuestas llegan sin nombre.', 'What people answer when they finish a course. Answers arrive without a name.'),
        courses.length ? downloadMenu([{ kind: 'surveys', name: tr('Encuestas', 'Surveys'), file: tr('encuestas', 'surveys') }]) : '')}
        ${courseTabs('encuestas')}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Curso', 'Course')}</th><th class="num">${tr('Respuestas', 'Answers')}</th>${QUESTIONS.map(([key]) => `<th class="num">${SHORT[key]}</th>`).join('')}</tr></thead><tbody>
        ${courses.length ? courses.map((row) => `<tr><td class="is-main" data-label="${tr('Curso', 'Course')}"><a href="#/courses/${encodeURIComponent(row.course_id)}"><strong>${esc(named(row, 'course_title'))}</strong></a></td><td class="num" data-label="${tr('Respuestas', 'Answers')}">${row.total}</td>${QUESTIONS.map(([key]) => `<td class="num" data-label="${SHORT[key]}">${score(row[key])}</td>`).join('')}</tr>`).join('')
        : empty(tr('Todavía no hay respuestas. La encuesta aparece en «Certificados» del campus cuando alguien termina un curso.', 'There are no answers yet. The survey shows up under “Certificates” in the campus when someone finishes a course.'), 5)}</tbody></table></div>
        ${comments.length ? `<section class="adm-card" id="survey-comments"><h2>${tr('Qué cambiarían', 'What they would change')}</h2><ul class="adm-list">${comments.map((row) => `<li><span>${esc(row.comment)}<br><span class="adm-muted adm-small">${esc(named(row, 'course_title'))} · ${day(row.day)}</span></span></li>`).join('')}</ul></section>` : ''}`;
}
