// Lo que comparten las pantallas de tareas del campus (la lista, el quiz y el trabajo escrito): íconos, nombres, fechas de entrega,
// consignas con sus listas y una forma de volver a dibujar una parte sin perder el foco. Los datos salen de coursework.js.
import { tr, esc } from './ui.js';
import { day, count } from './campus-kit.js';
import { linkify } from './campus-chat-view.js';
import { KIND_NAMES, schoolDay } from './coursework-rules.js';

const PATHS = {
    quiz: '<path d="M5 3h14v18H5Z"/><path d="m8 8 1.2 1.2L11.5 7M8 15l1.2 1.2 2.3-2.2M14 8.5h2.5M14 15.5h2.5"/>',
    questionnaire: '<path d="M4 4h16v12h-7l-4.5 4v-4H4Z"/><path d="M8 8.2h8M8 11.8h5"/>',
    written: '<path d="M18 10V3H5v18h6"/><path d="M8 7.5h7M8 11.5h5"/><path d="m13.5 21 .7-3.2 5.6-5.6 2.4 2.4-5.6 5.7Z"/>',
    field: '<path d="M20 4C10 4 5 8.5 5 14.2c0 2.8 2 4.8 4.8 4.8C15.5 19 20 14 20 4Z"/><path d="M4 21c1.8-5 5-8.5 10-11"/>',
    notes: '<path d="M4 6h12M4 11h9M4 16h5"/><path d="m14.5 19.5 6-6-2-2-6 6-.5 2.5Z"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>', next: '<path d="m9.5 6 6 6-6 6"/>', prev: '<path d="m14.5 6-6 6 6 6"/>',
    tick: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', cross: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>', dash: '<path d="M6 12h12"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', chat: '<path d="M4 5h16v11.5H11L6.5 20v-3.5H4Z"/><path d="M8 9.5h8M8 12.5h5"/>',
    call: '<path d="M5 4h4l1.5 4.5L8 10.2a12 12 0 0 0 5.8 5.8l1.7-2.5L20 15v4a1.5 1.5 0 0 1-1.5 1.5C10.5 20.5 3.5 13.5 3.5 5.5A1.5 1.5 0 0 1 5 4Z"/>',
    file: '<path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4"/>', upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>', camera: '<path d="M4 7.5h3.5L9 5h6l1.5 2.5H20V19H4Z"/><circle cx="12" cy="13" r="3.5"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="m6 7 1 14h10l1-14"/><path d="M9 7V4h6v3"/>', retry: '<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4"/><path d="M19.5 3.5v4h-4"/>', copy: '<rect x="8" y="8" width="13" height="13"/><path d="M16 8V3H3v13h5"/>',
    star: '<circle cx="12" cy="9" r="6"/><path d="m8.5 13.8-1.5 7.2 5-3 5 3-1.5-7.2"/>',
    book: '<path d="M2 5.5C4.5 4 7.5 4 12 6c4.5-2 7.5-2 10-.5V19c-2.5-1.5-5.5-1.5-10 .5-4.5-2-7.5-2-10-.5Z"/><path d="M12 6v13.5"/>', offline: '<path d="M4 4l16 16"/><path d="M8.5 15.5a5 5 0 0 1 6-.8M5 12a10 10 0 0 1 4-2.3M13 9a10 10 0 0 1 6 3M12 19h.01"/>'
};
export const glyph = (name, extra = '') => `<svg class="cp-icon${extra ? ` ${extra}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

export const kindName = (kind) => tr(...KIND_NAMES[kind]);
export const kindPlural = (kind) => ({ quiz: tr('Quizzes', 'Quizzes'), questionnaire: tr('Cuestionarios', 'Questionnaires'), written: tr('Trabajos escritos', 'Written work'), field: tr('Actividades de campo', 'Field activities') })[kind];

const number = (value) => new Intl.NumberFormat(tr('es-CR', 'en-US'), { maximumFractionDigits: 2 }).format(value);
export const points = (value) => (value === 1 ? tr('1 punto', '1 point') : `${number(value)} ${tr('puntos', 'points')}`);
export const outOf = (value, max) => tr(`${number(value)} de ${points(max)}`, `${number(value)} of ${points(max)}`);
// Varios datos en un renglón, separados por un punto. En el celular el punto no se separa del dato anterior: así ningún renglón
// empieza en él. La computadora conserva el texto en una sola pieza, para que no se mueva.
export const joinDots = (html) => (html.includes(' · ') ? `<span class="solo-amplio">${html}</span><span class="solo-celular">${html.replaceAll(' · ', '&nbsp;· ')}</span>` : html);
export const dotted = (list) => joinDots(list.filter(Boolean).join(' · '));
export const wordsText = (total) => count(total, 'palabra', 'palabras', 'word', 'words');
export const fileWeight = (bytes) => (bytes >= 1048576 ? `${number(Math.round(bytes / 104857.6) / 10)} MB` : `${number(Math.max(1, Math.round(bytes / 1024)))} KB`);

// Los tipos de archivo como los conoce la gente: «PDF, Word y fotos».
const FAMILIES = [[['pdf'], () => 'PDF'], [['doc', 'docx'], () => 'Word'], [['xls', 'xlsx'], () => 'Excel'], [['ppt', 'pptx'], () => 'PowerPoint'], [['odt', 'ods'], () => 'OpenDocument'], [['txt', 'csv'], () => tr('texto', 'text')], [['jpg', 'jpeg', 'png', 'webp'], () => tr('fotos', 'photos')]];
export const typesText = (types) => new Intl.ListFormat(tr('es', 'en'), { type: 'disjunction' }).format(FAMILIES.filter(([own]) => own.some((type) => types.includes(type))).map(([own, name]) => (own.length > 2 || own.every((type) => types.includes(type)) ? name() : own.filter((type) => types.includes(type)).map((type) => type.toUpperCase()).join('/'))));

// ---------- Fechas ----------

const near = (key) => day(key, { weekday: 'short', month: 'short', day: 'numeric' });
export const shortDate = (moment) => day(moment, { month: 'short', day: 'numeric' });
export const moment = (at) => day(at, { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export const clockTime = (at) => day(at, { hour: 'numeric', minute: '2-digit' });
const daysTo = (key) => Math.round((Date.parse(key) - Date.parse(schoolDay())) / 864e5);

// La fecha de una tarea en una frase: { text, tone: 'late' | 'soon' | 'plain' | 'none' }. El día es el de Costa Rica, donde se recibe.
export function dueText(item) {
    if (!item.dueOn) return { text: tr('Sin fecha', 'No due date'), tone: 'none' };
    const left = daysTo(item.dueOn);
    if (left < 0) return { text: item.closed ? tr(`Cerró el ${shortDate(item.dueOn)}`, `Closed ${shortDate(item.dueOn)}`) : tr(`Venció el ${shortDate(item.dueOn)}`, `Was due ${shortDate(item.dueOn)}`), tone: 'late' };
    if (left === 0) return { text: tr('Vence hoy', 'Due today'), tone: 'soon' };
    if (left === 1) return { text: tr('Vence mañana', 'Due tomorrow'), tone: 'soon' };
    return { text: tr(`Vence el ${near(item.dueOn)}`, `Due ${near(item.dueOn)}`), tone: 'plain' };
}
// Hasta qué hora se recibe, en la hora de este dispositivo y con su zona. `dueAt` es el instante en que termina el día.
export const dueClock = (item) => (item.dueAt ? day(new Date(Date.parse(item.dueAt) - 60_000), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }) : '');

// ---------- Textos del equipo ----------

// Consignas y comentarios: párrafos, y listas donde los renglones empiezan con «1.» o «-». Todo sale escapado.
export function prose(text) {
    const blocks = [];
    for (const line of String(text ?? '').split('\n')) {
        const [, mark, rest] = line.match(/^\s*(\d{1,2}[.)]|[-•*])\s+(.+)$/) ?? [];
        const type = !mark ? 'p' : /\d/.test(mark) ? 'ol' : 'ul';
        const last = blocks.at(-1);
        if (!line.trim()) blocks.push({ type: '' });
        else if (last?.type === type) last.lines.push(rest ?? line);
        else blocks.push({ type, start: Number.parseInt(mark, 10), lines: [rest ?? line] });
    }
    return blocks.filter((block) => block.type).map(({ type, start, lines }) => (type === 'p' ? `<p>${lines.map(linkify).join('<br>')}</p>`
        : `<${type}${type === 'ol' && start > 1 ? ` start="${start}"` : ''}>${lines.map((line) => `<li>${linkify(line)}</li>`).join('')}</${type}>`)).join('');
}

// ---------- Volver a dibujar ----------

const drawn = new WeakMap();
// Cambia una parte solo si es distinta. Si tenía el foco, vuelve al mismo control (por `id` o `data-key`).
export function patch(node, html) {
    if (!node || drawn.get(node) === html) return;
    const active = node.contains(document.activeElement) ? document.activeElement : null;
    const key = active && (active.id ? `#${CSS.escape(active.id)}` : active.dataset.key ? `[data-key="${CSS.escape(active.dataset.key)}"]` : '');
    drawn.set(node, html);
    node.innerHTML = html;
    if (key) node.querySelector(key)?.focus({ preventScroll: true });
}
export const chip = (text, tone = '') => `<span class="work-chip"${tone ? ` data-tone="${tone}"` : ''}>${esc(text)}</span>`;
