// «Días de estudio», en Mi progreso: el mapa de las últimas 16 semanas con casillas cuadradas y, al lado, esta semana, la
// pasada y lo que sigue según el plan de estudio del calendario. Las flechas y el detalle del día los maneja campus.js.
import { tr, lang, esc } from './ui.js';
import { demoAccount } from './data.js';
import { readActivity, heatmap, week, readGoal, dayKey } from './campus-activity.js';
import { studySessions } from './campus-calendar.js';

const WEEKS = 16;
const say = (date, options) => new Intl.DateTimeFormat(lang() === 'en' ? 'en-US' : 'es-CR', options).format(date);
const shortDay = (date) => say(date, { day: 'numeric', month: 'short' });
const lessons = (n) => `${n} ${n === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}`;
const minutes = (seconds) => (seconds < 60 ? `${Math.round(seconds)} s` : `${Math.round(seconds / 60)} min`);
const video = (seconds) => `${minutes(seconds)} ${tr('de video', 'of video')}`;
const hour = (date) => say(date, { hour: 'numeric', minute: '2-digit' });
const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function when(date) {
    const days = Math.round((new Date(`${dayKey(date)}T12:00`) - new Date(`${dayKey()}T12:00`)) / 864e5);
    if (days < 2) return upper(new Intl.RelativeTimeFormat(lang(), { numeric: 'auto' }).format(days, 'day'));
    return upper(say(date, { weekday: 'long', ...(days > 6 ? { day: 'numeric', month: 'long' } : {}) }));
}

export function daysBox(items) {
    const activity = readActivity();
    const grid = heatmap(WEEKS, activity);
    const thisWeek = grid.at(-1).map((cell) => cell.key);
    const since = demoAccount.memberSince ?? '';
    const plan = studySessions(items, thisWeek);
    const total = Object.values(activity).filter((entry) => entry.lessons > 0 || entry.seconds >= 30).length;
    const days = `${total} ${total === 1 ? tr('día activo', 'active day') : tr('días activos', 'active days')}`;
    const first = shortDay(grid[0][0].date);
    // Nombre del mes sobre la primera semana de cada mes.
    const months = grid.map((column, index) => (index === 0 || column[0].date.getMonth() !== grid[index - 1][0].date.getMonth() ? say(column[0].date, { month: 'short' }).replace('.', '') : ''));

    const cell = (day) => {
        const planned = day.key >= dayKey() && !day.level ? plan.on.get(day.key) : null;
        const text = esc([shortDay(day.date), ...(day.future ? [] : [lessons(day.lessons), minutes(day.seconds)]), ...(planned ? [`${tr('sesión de tu plan', 'session in your plan')}, ${hour(planned)}`] : day.future ? [tr('todavía no llega', 'still to come')] : [])].join(' · '));
        return `<span class="heat" role="gridcell" tabindex="${day.key === dayKey() ? 0 : -1}" data-level="${day.level}" data-future="false"${day.future ? ' data-soon="true"' : ''}${planned ? ' data-plan="true"' : ''}${!day.level && day.key < since ? ' data-before="true"' : ''} title="${text}" aria-label="${text}"></span>`;
    };

    const goal = readGoal();
    const now = week(activity);
    const last = grid.at(-2).reduce((sum, day) => ({ lessons: sum.lessons + day.lessons, seconds: sum.seconds + day.seconds }), { lessons: 0, seconds: 0 });
    const facts = [
        [tr('Esta semana', 'This week'), tr(`${now.lessons} de ${lessons(goal)}`, `${now.lessons} of ${lessons(goal)}`), `${now.lessons >= goal ? `${tr('Meta cumplida', 'Goal reached')} · ` : ''}${video(now.seconds)}`],
        [tr('Semana pasada', 'Last week'), last.lessons || last.seconds ? lessons(last.lessons) : tr('Sin estudio', 'No study'), last.seconds ? video(last.seconds) : last.lessons ? '' : tr('Cada semana empieza de nuevo.', 'Every week is a fresh start.')],
        ...(plan.next ? [
            [tr('Tus días de estudio', 'Your study days'), upper(new Intl.ListFormat(lang(), { style: 'short', type: 'unit' }).format(plan.weekdays.map((date) => say(date, { weekday: plan.weekdays.length > 2 ? 'short' : 'long' }).replace('.', '')))), `<a href="#calendario">${tr('Ver mi plan', 'See my plan')}</a>`],
            [tr('Próxima sesión', 'Next session'), `${when(plan.next.date)}, ${hour(plan.next.date)}`, `${plan.next.minutes} min · ${esc(plan.next.title)}`]
        ] : [[tr('Tu plan de estudio', 'Your study plan'), tr('Sin días elegidos', 'No days chosen yet'), `<a href="#calendario">${tr('Elegir mis días en el calendario', 'Choose my days in the calendar')}</a>`, true]])
    ];
    return `<div class="campus-section-head is-tight"><h2 id="heat-title">${tr('Días de estudio', 'Study days')}</h2><span class="campus-count">${days} · ${tr(`últimas ${WEEKS} semanas`, `last ${WEEKS} weeks`)}</span></div>
        <div class="campus-sub-box">
            <div class="days-row">
                <div class="days-map"><div class="heatmap-wrap" role="region" aria-label="${tr('Mapa de días de estudio', 'Study day map')}">
                    <ol class="heatmap-rows" aria-hidden="true">${[0, 2, 4, 6].map((row) => `<li style="grid-row:${row + 2}">${say(grid[0][row].date, { weekday: 'short' }).replace('.', '')}</li>`).join('')}</ol>
                    <div class="heatmap-grid">
                        <ol class="heat-months" aria-hidden="true">${months.map((name) => `<li>${name}</li>`).join('')}</ol>
                        <div class="heatmap" role="grid" aria-label="${tr(`Actividad desde el ${first}: ${days}. Usa las flechas para cambiar de día.`, `Activity since ${first}: ${days}. Use the arrow keys to change day.`)}">
                            ${grid.map((column) => `<div class="heat-col" role="row">${column.map(cell).join('')}</div>`).join('')}
                        </div>
                    </div>
                </div>
                <div class="heat-foot"><span id="heat-detail">${tr('Elige un día para ver el detalle', 'Choose a day to see the details')}</span>
                    <p class="heat-legend" aria-hidden="true">${tr('Menos', 'Less')} ${[0, 1, 2, 3, 4].map((level) => `<span class="heat" data-level="${level}"></span>`).join('')} ${tr('Más', 'More')}</p></div></div>
                <dl class="days-facts">${facts.map(([label, value, note, wide]) => `<div${wide ? ' class="is-wide"' : ''}><dt>${label}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`).join('')}</dl>
            </div>
        </div>`;
}
