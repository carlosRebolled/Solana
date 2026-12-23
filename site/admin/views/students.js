// Vista de los estudiantes de un curso: cómo va cada uno y a quién le conviene un mensaje.
import { esc, day, pill, plural, SOURCES } from '../core/format.js';
import { head, empty, noMatches, pager, csvLink, person, rowMenu } from '../core/html.js';
import { exportLabel, filterBar, filterSelect, filterSummary, hasFilters, listUrl, searchLabel } from '../core/filters.js';
import { tr, named } from '../core/language.js';
import { courseProgress } from './users.js';

// Filtros, con el nombre que llevan en la dirección. `studentQuery` los pasa a los del servidor.
export const STUDENT_FILTERS = ['avance', 'q', 'dias', 'orden'];
export const studentQuery = (filters) => ({ q: filters.q, state: STATES[filters.avance]?.[0] ?? '', days: filters.dias, sort: filters.orden });
// Clave en la dirección: [clave del servidor, texto de la etiqueta, tono].
const STATES = { 'sin-empezar': ['not_started', tr('Sin empezar', 'Not started'), ''], avanzando: ['active', tr('Avanzando', 'In progress'), 'info'], detenidos: ['stalled', tr('Se detuvo', 'Stalled'), 'warn'], terminaron: ['finished', tr('Terminó', 'Finished'), 'ok'] };
const statePill = (state) => { const [, text, tone] = Object.values(STATES).find(([key]) => key === state) ?? [state, state, '']; return pill(text, tone); };
const chipText = (key, days) => ({ '': tr('Todos', 'All'), 'sin-empezar': tr('Sin empezar', 'Not started'), avanzando: tr('Avanzando', 'In progress'), detenidos: tr(`Sin avanzar hace ${days} días`, `No progress in ${days} days`), terminaron: tr('Terminaron', 'Finished') }[key]);
const totalOf = (totals, key) => totals[key ? STATES[key][0] : 'total'];

const row = (student, canMail) => `<tr data-id="${esc(student.id)}"><td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: student.full_name, email: student.email, href: `#/personas/${encodeURIComponent(student.id)}` })}</td>
    <td class="is-wide" data-label="${tr('Avance', 'Progress')}">${courseProgress({ done: student.done, lessons: student.lessons })}</td><td class="is-state" data-label="${tr('Cómo va', 'Status')}">${statePill(student.state)}</td>
    <td data-label="${tr('Última clase', 'Last lesson')}">${student.last_at ? `<span class="nowrap">${day(student.last_at)}</span>` : '<span class="adm-muted adm-none">—</span>'}</td><td data-label="${tr('Acceso', 'Access')}"><span class="nowrap">${day(student.granted_at)}</span><br><span class="adm-muted adm-small">${esc(SOURCES[student.source] ?? student.source)}</span></td>
    <td data-label="${tr('Certificado', 'Certificate')}">${student.folio ? `<a class="nowrap" href="./certificado.html?folio=${encodeURIComponent(student.folio)}" target="_blank" rel="noopener">${esc(student.folio)}</a>${student.revoked_at ? ` ${pill(tr('Anulado', 'Revoked'), 'bad')}` : ''}` : '<span class="adm-muted adm-none">—</span>'}</td>
    <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions">${canMail ? `<button class="adm-btn ghost sm" type="button" data-write aria-label="${tr('Escribir a', 'Write to')} ${esc(student.full_name)}">${tr('Escribir', 'Write')}</button>` : ''}${student.status === 'active' ? rowMenu(`estudiante-${student.id}`, student.full_name, `<button class="adm-btn ghost sm" type="button" data-chat>${tr('Abrir chat', 'Open chat')}</button><a class="adm-btn ghost sm" href="${esc(listUrl('notificaciones', { nuevo: 1, persona: student.email }))}">${tr('Enviarle una notificación', 'Send a notification')}</a>`) : pill(tr('Cuenta desactivada', 'Account deactivated'), 'bad')}</div></td></tr>`;

// Sin el permiso de personas (colaboración) `data` trae solo los totales: se ven como cifras, sin nombres.
export function studentsPage({ data, filters: given = {}, exportUrl = '', canMail = false, canNotify = false }) {
    const { course, totals, days } = data;
    const section = `cursos/${encodeURIComponent(course.id)}/estudiantes`;
    const filters = { avance: '', q: '', dias: '', orden: '', ...given };
    const withNames = Array.isArray(data.students);
    const title = esc(named(course));
    const notify = canNotify && totals.total ? `<a class="adm-btn" href="${esc(listUrl('notificaciones', { nuevo: 1, curso: course.id }))}">${tr('Avisar a sus estudiantes', 'Notify the students')}</a>` : '';
    const top = head(tr('Estudiantes', 'Students'), `${title} · ${plural(totals.total, ...tr(['persona con acceso', 'personas con acceso'], ['person with access', 'people with access']))}`, `${withNames && totals.total ? csvLink(exportUrl, tr('estudiantes', 'students'), exportLabel(filters, data.total)) : ''}${notify}`, `<a href="#/cursos/${encodeURIComponent(course.id)}">← ${title}</a>`);
    if (!withNames) return `${top}${totals.total ? `<dl class="adm-facts">${Object.keys(STATES).map((key) => `<div><dt>${esc(chipText(key, days))}</dt><dd>${esc(totalOf(totals, key))}</dd></div>`).join('')}</dl>
        <p class="adm-muted adm-small">${tr('Los nombres y los correos solo los ve la administración.', 'Only administrators can see names and email addresses.')}</p>` : `<div class="adm-card adm-empty"><p>${tr('Este curso todavía no tiene estudiantes.', 'This course has no students yet.')}</p></div>`}`;
    // Los días y el orden no quitan personas de la lista.
    const filtered = hasFilters(filters, ['orden', 'dias']);
    return `${top}
    ${filterBar({ label: tr('Buscar estudiantes', 'Search students'), hint: tr('Nombre o correo', 'Name or email'), q: filters.q, hidden: { avance: filters.avance }, chips: ['', ...Object.keys(STATES)].map((key) => ({ href: listUrl(section, { ...filters, avance: key }), text: chipText(key, days), count: totalOf(totals, key), on: filters.avance === key })),
        selects: filterSelect('dias', tr('Sin avanzar desde hace', 'No progress for'), [['7', tr('7 días', '7 days')], ['', tr('14 días', '14 days')], ['30', tr('30 días', '30 days')]], filters.dias === '14' ? '' : filters.dias) + filterSelect('orden', tr('Orden', 'Sort by'), [['', tr('Acceso reciente', 'Newest access')], ['name', tr('Nombre', 'Name')], ['progress', tr('Más avance', 'Most progress')], ['last', tr('Última clase', 'Last lesson')]], filters.orden) })}
    ${filterSummary({ section, filters, ...data, one: tr('estudiante', 'student'), many: tr('estudiantes', 'students'), labels: { q: searchLabel } })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('Avance', 'Progress')}</th><th>${tr('Cómo va', 'Status')}</th><th>${tr('Última clase', 'Last lesson')}</th><th>${tr('Acceso', 'Access')}</th><th>${tr('Certificado', 'Certificate')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
    ${data.students.length ? data.students.map((student) => row(student, canMail)).join('') : filtered ? noMatches(7, `#/${section}`) : empty(tr('Este curso todavía no tiene estudiantes. Aparecen aquí al comprarlo, al usar una beca o cuando el equipo les da acceso.', 'This course has no students yet. They show up here when they buy it, use a scholarship or get access from the team.'), 7, { name: 'personas' })}
    </tbody></table></div>${pager(data, listUrl(section, filters))}`;
}
