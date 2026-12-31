// Piezas que comparten el campus de quien dirige y el del estudiante de un equipo. Devuelven HTML con el texto ya escapado.
import { tr, esc } from './ui.js';
import { findCourse } from './data.js';
import { photoAttrs } from './photos.js';
import { schoolToday } from './course-sale.js';
import { atNoon, count, day } from './campus-kit.js';
import { windowState } from './course-window.js';

export const DUE_SOON = 7;
/** Cuántos días faltan para una fecha; negativo si ya pasó. Cuenta con el día de la escuela, como el servidor. */
export const daysTo = (dueOn, today = schoolToday()) => Math.round((atNoon(dueOn) - atNoon(today)) / 864e5);

export const box = (id, title, body, { more = '', hint = '', tone = '' } = {}) => `<section class="campus-box dir-box${tone ? ` ${tone}` : ''}" aria-labelledby="${id}"><div class="dir-box-head"><div><h2 id="${id}" tabindex="-1">${title}</h2>${hint ? `<p>${hint}</p>` : ''}</div>${more}</div>${body}</section>`;
export const more = (href, text) => `<a class="dir-more" href="${href}">${text}</a>`;
export const none = (text) => `<p class="dir-none">${text}</p>`;

const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0] ?? '').join('').toUpperCase();
export const face = (name, size = '') => `<span class="dir-face${size ? ` is-${size}` : ''}" aria-hidden="true">${esc(initials(name))}</span>`;
export function faces(names, max = 5) {
    const rest = names.length - max;
    return `<span class="dir-faces" aria-hidden="true">${names.slice(0, max).map((name) => face(name, 'small')).join('')}${rest > 0 ? `<span class="dir-face is-small">+${rest}</span>` : ''}</span>`;
}

/** La foto de un curso; vacío si hoy no está en el catálogo. */
export function photo(id, sizes = '96px') {
    const image = findCourse(id)?.image;
    return image ? `<img class="dir-photo" ${photoAttrs(image, sizes)} alt="" width="320" height="200" loading="lazy" decoding="async">` : '<span class="dir-photo" aria-hidden="true"></span>';
}

/** Cuánto falta para una fecha, con tono: vencida, cerca o tranquila. */
export function dueBadge(dueOn) {
    if (!dueOn) return '';
    const days = daysTo(dueOn);
    const text = days < 0 ? tr(`Venció hace ${count(-days, 'día', 'días')}`, `${count(-days, '', '', 'day', 'days')} overdue`)
        : days === 0 ? tr('Vence hoy', 'Due today') : days === 1 ? tr('Vence mañana', 'Due tomorrow') : tr(`Faltan ${days} días`, `${days} days left`);
    return `<span class="due-badge" data-tone="${days < 0 ? 'late' : days <= DUE_SOON ? 'soon' : 'calm'}">${text}</span>`;
}

/** Cuándo se puede ver un curso, con lo que falta: «Abre en 10 días · cierra en 20 días». Vacío si no tiene fechas. */
export function windowText({ opensOn, dueOn }) {
    const [opens, closes] = [opensOn, dueOn].map((date) => (date ? daysTo(date) : null));
    const inDays = (days) => (days === 0 ? tr('hoy', 'today') : days === 1 ? tr('mañana', 'tomorrow') : tr(`en ${days} días`, `in ${days} days`));
    if (closes !== null && closes < 0) return tr(`Cerró el ${day(dueOn)}`, `Closed on ${day(dueOn)}`);
    const start = opens > 0 ? tr(`Abre ${inDays(opens)}`, `Opens ${inDays(opens)}`) : '';
    const end = closes === null ? '' : start ? tr(`cierra ${inDays(closes)}`, `closes ${inDays(closes)}`) : tr(`Cierra ${inDays(closes)}`, `Closes ${inDays(closes)}`);
    return [start, end].filter(Boolean).join(' · ');
}
export const accessOf = (course) => windowState(course, schoolToday());
/** La etiqueta de un curso que hoy no se puede ver. */
export const lockedPill = (course) => ({ soon: `<span class="org-pill" data-tone="locked">${tr('Todavía no abre', 'Not open yet')}</span>`, closed: `<span class="org-pill" data-tone="locked">${tr('Cerrado', 'Closed')}</span>` }[accessOf(course)] ?? '');

export const STATES = ['late', 'new', 'started', 'finished'];
export const stateName = (state) => ({ late: tr('Con atraso', 'Overdue'), new: tr('Sin empezar', 'Not started'), started: tr('En curso', 'In progress'), finished: tr('Terminaron', 'Finished'), none: tr('Sin cursos', 'No courses') }[state]);
/** Una barra repartida por estado. `totals`: { late, new, started, finished }. */
export const stack = (totals) => `<span class="dir-stack" aria-hidden="true">${['finished', 'started', 'new', 'late'].filter((state) => totals[state]).map((state) => `<i data-tone="${state}" style="flex-grow:${totals[state]}"></i>`).join('')}</span>`;
export const tally = (list, stateOf) => list.reduce((sum, row) => { const state = stateOf(row); return { ...sum, [state]: (sum[state] ?? 0) + 1 }; }, {});
