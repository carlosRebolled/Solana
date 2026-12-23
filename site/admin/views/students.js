// Vista de los estudiantes de un curso: cómo va cada uno y a quién le conviene un mensaje.
import { esc, day, pill, plural, SOURCES } from '../core/format.js';
import { head, empty, noMatches, pager, csvLink, person, rowMenu } from '../core/html.js';
import { exportLabel, filterBar, filterSelect, filterSummary, hasFilters, listUrl, searchLabel } from '../core/filters.js';
import { courseProgress } from './users.js';

// Filtros, con el nombre que llevan en la dirección. `studentQuery` los pasa a los del servidor.
export const STUDENT_FILTERS = ['avance', 'q', 'dias', 'orden'];
export const studentQuery = (filters) => ({ q: filters.q, state: STATES[filters.avance]?.[0] ?? '', days: filters.dias, sort: filters.orden });
// Clave en la dirección: [clave del servidor, texto de la etiqueta, tono].
const STATES = { 'sin-empezar': ['not_started', 'Sin empezar', ''], avanzando: ['active', 'Avanzando', 'info'], detenidos: ['stalled', 'Se detuvo', 'warn'], terminaron: ['finished', 'Terminó', 'ok'] };
const statePill = (state) => { const [, text, tone] = Object.values(STATES).find(([key]) => key === state) ?? [state, state, '']; return pill(text, tone); };
const chipText = (key, days) => ({ '': 'Todos', 'sin-empezar': 'Sin empezar', avanzando: 'Avanzando', detenidos: `Sin avanzar hace ${days} días`, terminaron: 'Terminaron' }[key]);
const totalOf = (totals, key) => totals[key ? STATES[key][0] : 'total'];

const row = (student, canMail) => `<tr data-id="${esc(student.id)}"><td class="is-main" data-label="Persona">${person({ name: student.full_name, email: student.email, href: `#/personas/${encodeURIComponent(student.id)}` })}</td>
    <td class="is-wide" data-label="Avance">${courseProgress({ done: student.done, lessons: student.lessons })}</td><td class="is-state" data-label="Cómo va">${statePill(student.state)}</td>
    <td data-label="Última clase">${student.last_at ? `<span class="nowrap">${day(student.last_at)}</span>` : '<span class="adm-muted adm-none">—</span>'}</td><td data-label="Acceso"><span class="nowrap">${day(student.granted_at)}</span><br><span class="adm-muted adm-small">${esc(SOURCES[student.source] ?? student.source)}</span></td>
    <td data-label="Certificado">${student.folio ? `<a class="nowrap" href="./certificado.html?folio=${encodeURIComponent(student.folio)}" target="_blank" rel="noopener">${esc(student.folio)}</a>${student.revoked_at ? ` ${pill('Anulado', 'bad')}` : ''}` : '<span class="adm-muted adm-none">—</span>'}</td>
    <td class="is-actions" data-label="Acciones"><div class="adm-actions">${canMail ? `<button class="adm-btn ghost sm" type="button" data-write aria-label="Escribir a ${esc(student.full_name)}">Escribir</button>` : ''}${student.status === 'active' ? rowMenu(`estudiante-${student.id}`, student.full_name, `<button class="adm-btn ghost sm" type="button" data-chat>Abrir chat</button><a class="adm-btn ghost sm" href="${esc(listUrl('notificaciones', { nuevo: 1, persona: student.email }))}">Enviarle una notificación</a>`) : pill('Cuenta desactivada', 'bad')}</div></td></tr>`;

// Sin el permiso de personas (colaboración) `data` trae solo los totales: se ven como cifras, sin nombres.
export function studentsPage({ data, filters: given = {}, exportUrl = '', canMail = false, canNotify = false }) {
    const { course, totals, days } = data;
    const section = `cursos/${encodeURIComponent(course.id)}/estudiantes`;
    const filters = { avance: '', q: '', dias: '', orden: '', ...given };
    const named = Array.isArray(data.students);
    const notify = canNotify && totals.total ? `<a class="adm-btn" href="${esc(listUrl('notificaciones', { nuevo: 1, curso: course.id }))}">Avisar a sus estudiantes</a>` : '';
    const top = head('Estudiantes', `${esc(course.title)} · ${plural(totals.total, 'persona con acceso', 'personas con acceso')}`, `${named && totals.total ? csvLink(exportUrl, 'estudiantes', exportLabel(filters, data.total)) : ''}${notify}`, `<a href="#/cursos/${encodeURIComponent(course.id)}">← ${esc(course.title)}</a>`);
    if (!named) return `${top}${totals.total ? `<dl class="adm-facts">${Object.keys(STATES).map((key) => `<div><dt>${esc(chipText(key, days))}</dt><dd>${esc(totalOf(totals, key))}</dd></div>`).join('')}</dl>
        <p class="adm-muted adm-small">Los nombres y los correos solo los ve la administración.</p>` : '<div class="adm-card adm-empty"><p>Este curso todavía no tiene estudiantes.</p></div>'}`;
    // Los días y el orden no quitan personas de la lista.
    const filtered = hasFilters(filters, ['orden', 'dias']);
    return `${top}
    ${filterBar({ label: 'Buscar estudiantes', hint: 'Nombre o correo', q: filters.q, hidden: { avance: filters.avance }, chips: ['', ...Object.keys(STATES)].map((key) => ({ href: listUrl(section, { ...filters, avance: key }), text: chipText(key, days), count: totalOf(totals, key), on: filters.avance === key })),
        selects: filterSelect('dias', 'Sin avanzar desde hace', [['7', '7 días'], ['', '14 días'], ['30', '30 días']], filters.dias === '14' ? '' : filters.dias) + filterSelect('orden', 'Orden', [['', 'Acceso reciente'], ['name', 'Nombre'], ['progress', 'Más avance'], ['last', 'Última clase']], filters.orden) })}
    ${filterSummary({ section, filters, ...data, one: 'estudiante', many: 'estudiantes', labels: { q: searchLabel } })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Persona</th><th>Avance</th><th>Cómo va</th><th>Última clase</th><th>Acceso</th><th>Certificado</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
    ${data.students.length ? data.students.map((student) => row(student, canMail)).join('') : filtered ? noMatches(7, `#/${section}`) : empty('Este curso todavía no tiene estudiantes. Aparecen aquí al comprarlo, al usar una beca o cuando el equipo les da acceso.', 7, { name: 'personas' })}
    </tbody></table></div>${pager(data, listUrl(section, filters))}`;
}
