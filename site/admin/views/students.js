// Vista de los estudiantes de un curso: cómo va cada uno y a quién le conviene un mensaje.
import { esc, day, pill, plural, SOURCES } from '../core/format.js';
import { head, empty, noMatches, pager, downloadMenu, person, rowMenu } from '../core/html.js';
import { exportNote, filterBar, filterSelect, filterSummary, hasFilters, listUrl, searchLabel } from '../core/filters.js';
import { tr, inLang, named } from '../core/language.js';
import { reachCard } from './reach.js';
import { courseProgress } from './users.js';

// Filtros, con el nombre que llevan en la dirección. `studentQuery` los pasa a los del servidor.
export const STUDENT_FILTERS = ['avance', 'q', 'dias', 'orden'];
export const studentQuery = (filters) => ({ q: filters.q, state: STATES[filters.avance]?.[0] ?? '', days: filters.dias, sort: filters.orden });
// Clave en la dirección: [clave del servidor, texto de la etiqueta, tono].
const STATES = { 'sin-empezar': ['not_started', tr('Sin empezar', 'Not started'), ''], avanzando: ['active', tr('Avanzando', 'In progress'), 'info'], detenidos: ['stalled', tr('Se detuvo', 'Stalled'), 'warn'], terminaron: ['finished', tr('Terminó', 'Finished'), 'ok'] };
const statePill = (state) => { const [, text, tone] = Object.values(STATES).find(([key]) => key === state) ?? [state, state, '']; return pill(text, tone); };
const chipText = (key, days) => ({ '': tr('Todos', 'All'), 'sin-empezar': tr('Sin empezar', 'Not started'), avanzando: tr('Avanzando', 'In progress'), detenidos: tr(`Sin avanzar hace ${days} días`, `No progress in ${days} days`), terminaron: tr('Terminaron', 'Finished') }[key]);
const nextLesson = (student, lessons) => {
    const lesson = lessons.find((item) => item.position === student.next_position);
    return lesson ? `${lesson.position}. ${esc(inLang(lesson))}` : '<span class="adm-muted adm-none">—</span>';
};
const totalOf = (totals, key) => totals[key ? STATES[key][0] : 'total'];

// Sin el permiso de personas la fila trae el nombre y el avance, sin correo ni enlace a su ficha.
const row = (student, canMail, lessons, canPeople) => `<tr data-id="${esc(student.id)}"><td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: student.full_name, ...(canPeople ? { email: student.email, href: `#/people/${encodeURIComponent(student.id)}` } : {}) })}</td>
    <td class="is-wide" data-label="${tr('Avance', 'Progress')}">${courseProgress({ done: student.done, lessons: student.lessons })}</td><td class="is-state" data-label="${tr('Cómo va', 'Status')}">${statePill(student.state)}</td>
    <td class="is-next" data-label="${tr('Le sigue', 'Next lesson')}">${nextLesson(student, lessons)}</td>
    <td data-label="${tr('Última clase', 'Last lesson')}">${student.last_at ? `<span class="nowrap">${day(student.last_at)}</span>` : '<span class="adm-muted adm-none">—</span>'}</td><td data-label="${tr('Acceso', 'Access')}"><span class="nowrap">${day(student.granted_at)}</span><br><span class="adm-muted adm-small">${esc(SOURCES[student.source] ?? student.source)}</span></td>
    <td data-label="${tr('Certificado', 'Certificate')}">${student.folio ? `<a class="nowrap" href="./certificate.html?folio=${encodeURIComponent(student.folio)}" target="_blank" rel="noopener">${esc(student.folio)}</a>${student.revoked_at ? ` ${pill(tr('Anulado', 'Revoked'), 'bad')}` : ''}` : '<span class="adm-muted adm-none">—</span>'}</td>
    <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions">${canMail ? `<button class="adm-btn ghost sm" type="button" data-write aria-label="${tr('Escribir a', 'Write to')} ${esc(student.full_name)}">${tr('Escribir', 'Write')}</button>` : ''}${student.status === 'active' ? rowMenu(`estudiante-${student.id}`, student.full_name, `<button class="adm-btn ghost sm" type="button" data-chat>${tr('Abrir chat', 'Open chat')}</button><a class="adm-btn ghost sm" href="${esc(listUrl('notificaciones', { nuevo: 1, persona: student.email }))}">${tr('Enviarle una notificación', 'Send a notification')}</a>`) : pill(tr('Cuenta desactivada', 'Account deactivated'), 'bad')}</div></td></tr>`;

// Sin el permiso de personas (colaboración) `data` trae solo los totales: se ven como cifras, sin nombres.
export function studentsPage({ data, filters: given = {}, exportUrl = '', canMail = false, canNotify = false, canPeople = true }) {
    const { course, totals, days, lessons = [] } = data;
    const section = `cursos/${encodeURIComponent(course.id)}/estudiantes`;
    const filters = { avance: '', q: '', dias: '', orden: '', ...given };
    const withNames = Array.isArray(data.students);
    const title = esc(named(course));
    // Con una ficha puesta, el aviso va solo a quienes van así. Buscando un nombre no: el aviso no es solo para esa persona.
    const chosen = filters.q ? '' : STATES[filters.avance]?.[0] ?? '';
    const count = totalOf(totals, chosen ? filters.avance : '');
    const notify = canNotify && count ? `<a class="adm-btn" href="${esc(listUrl('notificaciones', { nuevo: 1, curso: course.id, parte: chosen, dias: chosen ? String(days) : '' }))}">${chosen ? count === 1 ? tr('Avisar a esta persona', 'Notify this person') : tr(`Avisar a estas ${count} personas`, `Notify these ${count} people`) : tr('Avisar a sus estudiantes', 'Notify the students')}</a>` : '';
    const top = head(tr('Estudiantes', 'Students'), `${title} · ${plural(totals.total, ...tr(['persona con acceso', 'personas con acceso'], ['person with access', 'people with access']))}`, `${withNames && canPeople && totals.total ? downloadMenu([{ kind: 'students', name: tr('Estudiantes', 'Students'), file: tr('estudiantes', 'students'), url: exportUrl, query: { ...studentQuery(filters), course: course.id } }], exportNote(filters, data.total)) : ''}${notify}`, `<a href="#/courses/${encodeURIComponent(course.id)}">← ${title}</a>`);
    const reach = reachCard({ course, lessons, totals, days });
    // Cada cifra, con su aviso para esas personas.
    const tell = (key) => (canNotify && totalOf(totals, key) ? `<small><a href="${esc(listUrl('notificaciones', { nuevo: 1, curso: course.id, parte: STATES[key][0], dias: String(days) }))}">${totalOf(totals, key) === 1 ? tr('Avisarle', 'Notify them') : tr('Avisarles', 'Notify them')}<span class="sr-only">: ${esc(chipText(key, days))}</span></a></small>` : '');
    const since = `<nav class="reach-days" aria-label="${tr('Sin avanzar desde hace', 'No progress for')}"><span>${tr('Sin avanzar desde hace', 'No progress for')}</span>${[7, 14, 30].map((value) => `<a class="adm-chip" href="${esc(listUrl(section, { dias: value === 14 ? '' : value }))}"${value === days ? ' aria-current="true"' : ''}>${value} ${tr('días', 'days')}</a>`).join('')}</nav>`;
    if (!withNames) return `${top}${totals.total ? `<dl class="adm-facts">${Object.keys(STATES).map((key) => `<div><dt>${esc(chipText(key, days))}</dt><dd>${esc(totalOf(totals, key))}${tell(key)}</dd></div>`).join('')}</dl>${since}${reach}
        <p class="adm-muted adm-small">${tr('Los nombres y los correos solo los ve la administración.', 'Only administrators can see names and email addresses.')}</p>` : `<div class="adm-card adm-empty"><p>${tr('Este curso todavía no tiene estudiantes.', 'This course has no students yet.')}</p></div>`}`;
    // Los días y el orden no quitan personas de la lista.
    const filtered = hasFilters(filters, ['orden', 'dias']);
    return `${top}
    ${filterBar({ label: tr('Buscar estudiantes', 'Search students'), hint: canPeople ? tr('Nombre o correo', 'Name or email') : tr('Nombre', 'Name'), q: filters.q, hidden: { avance: filters.avance }, chips: ['', ...Object.keys(STATES)].map((key) => ({ href: listUrl(section, { ...filters, avance: key }), text: chipText(key, days), count: totalOf(totals, key), on: filters.avance === key })),
        selects: filterSelect('dias', tr('Sin avanzar desde hace', 'No progress for'), [['7', tr('7 días', '7 days')], ['', tr('14 días', '14 days')], ['30', tr('30 días', '30 days')]], filters.dias === '14' ? '' : filters.dias) + filterSelect('orden', tr('Orden', 'Sort by'), [['', tr('Acceso reciente', 'Newest access')], ['name', tr('Nombre', 'Name')], ['progress', tr('Más avance', 'Most progress')], ['last', tr('Última clase', 'Last lesson')]], filters.orden) })}
    ${filterSummary({ section, filters, ...data, one: tr('estudiante', 'student'), many: tr('estudiantes', 'students'), labels: { q: searchLabel } })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('Avance', 'Progress')}</th><th>${tr('Cómo va', 'Status')}</th><th>${tr('Le sigue', 'Next lesson')}</th><th>${tr('Última clase', 'Last lesson')}</th><th>${tr('Acceso', 'Access')}</th><th>${tr('Certificado', 'Certificate')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
    ${data.students.length ? data.students.map((student) => row(student, canMail, lessons, canPeople)).join('') : filtered ? noMatches(8, listUrl(section)) : empty(tr('Este curso todavía no tiene estudiantes. Aparecen aquí al comprarlo, al usar una beca o cuando el equipo les da acceso.', 'This course has no students yet. They show up here when they buy it, use a scholarship or get access from the team.'), 8, { name: 'personas' })}
    </tbody></table></div>${pager(data, listUrl(section, filters))}${reach}`;
}
