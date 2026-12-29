// «Lo último que hiciste», en el inicio de quien no ve el registro completo: una bitácora por día, con el ícono de cada cosa y el
// nombre enlazado, y arriba lo hecho en la semana.
import { esc, plural, when } from '../core/format.js';
import { icon } from '../core/icons.js';
import { dayTitle } from './chat.js';
import { workText } from './dashboard.js';
import { tr } from '../core/language.js';

const KINDS = [[/^(course|lesson|media\.video)/, 'cursos'], [/^(school|path)/, 'escuelas'], [/^media/, 'archivos'], [/^post/, 'blog'], [/^(chat|template)/, 'chat'], [/^feedback/, 'mensajes'], [/^notification/, 'notificaciones'], [/^task/, 'tareas'], [/^(assignment|submission)/, 'entregas']];
const HREF = { course: (id) => `#/courses/${id}`, chat: (id) => `#/chat/${id}`, post: (id) => `#/blog?edit=${id}`, notification: (id) => `#/notifications/${id}`, task: () => '#/tasks', submission: (id) => `#/submissions/${id}`, assignment: (id) => `#/courses/-/assignments/${id}` };

// `week`: { chats, lessons, posts, tasks } de Desk.get(). Lo que está en cero no se dice.
export function weekLine(week = {}) {
    const parts = [
        week.chats && plural(week.chats, ...tr(['chat respondido', 'chats respondidos'], ['chat answered', 'chats answered'])), week.lessons && plural(week.lessons, ...tr(['clase', 'clases'], ['lesson', 'lessons'])),
        week.posts && plural(week.posts, ...tr(['artículo', 'artículos'], ['post', 'posts'])), week.tasks && plural(week.tasks, ...tr(['pendiente hecho', 'pendientes hechos'], ['to-do done', 'to-dos done']))
    ].filter(Boolean);
    return parts.length ? tr(`Esta semana: ${parts.join(', ')}.`, `This week: ${parts.join(', ')}.`) : '';
}

// `recent`: los cambios de esta cuenta (stats.recent). `titles`: nombres de los cursos por su id.
export function fieldLog({ recent, titles = new Map(), week, now = new Date() }) {
    const days = [...new Set(recent.map((entry) => dayTitle(entry.at, now)))];
    const line = weekLine(week);
    const item = (entry) => {
        const [area, verb] = entry.action.split('.');
        const text = esc(workText(entry, titles));
        const alive = entry.target && verb !== 'delete' && (entry.target_name || titles.has(entry.target) || area === 'task');
        return `<li>${icon(KINDS.find(([kind]) => kind.test(entry.action))?.[1] ?? 'registro')}<span>${alive && HREF[area] ? `<a href="${esc(HREF[area](encodeURIComponent(entry.target)))}">${text}</a>` : text}</span><time class="sr-only" datetime="${esc(entry.at)}">${when(entry.at)}</time></li>`;
    };
    return `<section class="adm-card" id="recent-work"><h2>${icon('registro')}${tr('Lo último que hiciste', 'Your latest changes')}</h2>${line ? `<p class="team-week">${line}</p>` : ''}${recent.length
        ? `<div class="team-log">${days.map((day) => `<section><h3>${esc(day)}</h3><ul>${recent.filter((entry) => dayTitle(entry.at, now) === day).map(item).join('')}</ul></section>`).join('')}</div>`
        : `<p class="adm-muted">${tr('Aquí sale lo que vayas haciendo en el panel.', 'What you do in the panel will show up here.')}</p>`}</section>`;
}
