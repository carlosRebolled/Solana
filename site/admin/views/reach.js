// Hasta dónde llega la gente en un curso, clase por clase: el perfil del sendero (cada clase es una estación y la altura, cuántas
// personas la completaron) y, en una pantalla angosta o con muchas clases, las mismas cifras en barras. Solo números, sin nombres.
import { esc } from '../core/format.js';
import { tr, inLang } from '../core/language.js';
import { STOPPED_MIN } from '../core/course-reach.js';

const PROFILE_MAX = 12; // con más clases, los nombres no caben debajo de cada estación

// `lessons`: [{ id, position, title_es, title_en, done, waiting }]; `waiting`: cuántas personas detenidas la tienen como siguiente.
export function reachCard({ course, lessons, totals, days }) {
    if (!totals.total || !lessons.length) return '';
    const base = `#/courses/${encodeURIComponent(course.id)}?section=lessons`;
    const moved = lessons.some((lesson) => lesson.done);
    const height = (value) => 100 - Math.round((value / Math.max(1, totals.total)) * 100);
    const columns = lessons.length + 1;
    const points = [totals.total, ...lessons.map((lesson) => lesson.done)].map((value, index) => [((index + 0.5) / columns) * 100, height(value)]);
    const line = points.map(([x, y]) => `${x.toFixed(2)},${y}`).join(' ');
    const profile = moved && lessons.length > 1 && lessons.length <= PROFILE_MAX;
    const place = (value) => `--y:${Math.round(28 + height(value) * 1.3)}px;--w:${100 - height(value)}%`;
    const item = (lesson, index) => `<li style="${place(lesson.done)}"><span class="reach-dot" aria-hidden="true"></span><span class="reach-name"><b>${lesson.position}</b> <a href="${esc(base)}" title="${esc(inLang(lesson))}">${esc(inLang(lesson))}</a></span>
        <span class="reach-bar" aria-hidden="true"></span><span class="reach-count">${tr(`${lesson.done} de ${totals.total}`, `${lesson.done} of ${totals.total}`)}${index === 0 && !profile ? ` <span class="sr-only">${tr('la completaron', 'completed it')}</span>` : ''}</span></li>`;
    return `<section class="adm-card reach-card" aria-labelledby="reach-title"><h2 id="reach-title">${tr('Avance por clase', 'Progress by lesson')}</h2>
        <p class="adm-muted adm-small">${tr('Cuántas personas completaron cada clase, de las que tienen acceso.', 'How many people completed each lesson, out of those with access.')}</p>
        ${stoppedText({ course, lessons, totals, days })}
        ${moved ? `<div class="reach${profile ? ' is-profile' : ''}" style="--n:${columns}">${profile ? `<div class="reach-land" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="${points[0][0].toFixed(2)},100 ${line} ${points.at(-1)[0].toFixed(2)},100"/><polyline points="${line}" vector-effect="non-scaling-stroke"/></svg></div>` : ''}
            <ol><li class="is-start" style="${place(totals.total)}"><span class="reach-dot" aria-hidden="true"></span><span class="reach-name">${tr('Con acceso', 'With access')}</span><span class="reach-bar" aria-hidden="true"></span><span class="reach-count">${totals.total}</span></li>${lessons.map(item).join('')}</ol></div>`
        : `<p class="reach-none">${tr('Todavía nadie ha completado una clase.', 'Nobody has completed a lesson yet.')}</p>`}</section>`;
}

// «5 de las 8 personas que se detuvieron tienen pendiente «Seguridad»». Solo si son varias: con una o dos no dice nada del curso.
export function stoppedText({ course, lessons, totals, days }) {
    const most = lessons.reduce((top, lesson) => (lesson.waiting > (top?.waiting ?? 0) ? lesson : top), null);
    if (!most || totals.stalled < STOPPED_MIN || most.waiting < 2) return '';
    const link = `<a href="#/courses/${encodeURIComponent(course.id)}?section=lessons">${tr(`«${esc(inLang(most))}»`, `“${esc(inLang(most))}”`)}</a>`;
    return `<p class="reach-stop">${tr(`${most.waiting} de las ${totals.stalled} personas sin avanzar hace ${days} días se quedaron antes de ${link}.`, `${most.waiting} of the ${totals.stalled} people with no progress in ${days} days stopped before ${link}.`)}</p>`;
}
