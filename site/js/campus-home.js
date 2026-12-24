// Piezas del inicio del campus: la primera tarjeta cuando no hay clase para seguir (todo terminado, o un curso que
// todavía no abre) y el reparto de las cajas en las dos columnas, para que ninguna quede con un hueco abajo.
import { tr, t, esc, courseText } from './ui.js';
import { photoAttrs } from './photos.js';
import { saleSummary } from './campus-trail.js';
import { diplomaPreview } from './campus-papers.js';

/**
 * Todo terminado: el certificado en pequeño, qué se logró y el curso que sigue en la ruta.
 * `paper`: si hay un certificado que mostrar (uno anulado no se muestra: va la foto del curso).
 */
export function finishCard({ item, paper, date, text, next }, { icon, courseHref }) {
    const { title } = item.text;
    const follow = next ? `<div class="finish-next">
            <img ${photoAttrs(next.course.image, '72px')} alt="" width="72" height="72" loading="lazy">
            <div><p class="campus-eyebrow">${tr('Sigue en tu ruta', 'Next on your path')} · ${esc(t(next.path.title))}</p>
                <strong>${esc(courseText(next.course).title)}</strong><small>${saleSummary(next.course)}</small></div>
            <a class="btn btn-outline btn-small" href="${courseHref(next.course.id)}">${tr('Ver curso', 'View course')}<span class="sr-only">: ${esc(courseText(next.course).title)}</span></a>
        </div>` : '';
    return `<article class="campus-resume is-finish" id="home-finish">
        ${paper ? `<div class="finish-paper">${diplomaPreview(item.id, title)}</div>` : `<img ${photoAttrs(item.course.image, '(max-width: 700px) 80vw, 360px')} alt="" width="520" height="300">`}
        <div class="campus-resume-body">
            <p class="campus-eyebrow">${[tr('Curso completado', 'Course completed'), date].filter(Boolean).join(' · ')}</p>
            <h2>${esc(title)}</h2>
            <p class="muted" id="home-done">${text}</p>
            <p class="finish-actions"><a class="btn btn-primary" href="#certificados">${tr('Ver certificados', 'View certificates')} ${icon('chevronRight')}</a>${next ? '' : `<a class="btn btn-outline" href="#catalogo">${tr('Buscar otro curso', 'Find another course')}</a>`}</p>
        </div>
        ${follow}
    </article>`;
}

/** Con cursos que todavía no abren: el que abre primero, cuándo, y qué se puede hacer mientras tanto. */
export function waitingCard({ item, opens, days }, { icon, courseHref }) {
    return `<article class="campus-resume" id="home-waiting">
        <img ${photoAttrs(item.course.image, '(max-width: 700px) 80vw, 360px')} alt="" width="520" height="300">
        <div class="campus-resume-body">
            <p class="campus-eyebrow">${days ? (days === 1 ? tr('Falta 1 día', '1 day to go') : tr(`Faltan ${days} días`, `${days} days to go`)) : tr('Ya es tuyo', 'Already yours')}</p>
            <h2>${esc(item.text.title)}</h2>
            <p class="muted">${opens ? `${opens}. ${tr('Mientras tanto puedes ver su temario.', 'Meanwhile you can look at its syllabus.')}` : tr('Este curso todavía no tiene clases publicadas.', 'This course has no published lessons yet.')}</p>
            <p class="finish-actions"><a class="btn btn-primary" href="${courseHref(item.id)}">${tr('Ver temario', 'View syllabus')} ${icon('chevronRight')}</a>${days ? `<a class="btn btn-outline" href="#calendario">${tr('Elegir mis días de estudio', 'Pick my study days')}</a>` : ''}</p>
        </div>
    </article>`;
}

// Alto aproximado de cada caja, en píxeles y con letra normal, cuando el inicio va en dos columnas. No hace falta que sea
// exacto: solo decide en qué columna va el sendero y en cuál la actividad reciente. Lo que sobra lo llena la última caja.
const HEIGHT = { stats: 116, steps: 262, courses: 88, course: 208, trail: 265, todo: 90, task: 62, week: 320, stamps: 310, feed: 100, event: 57, gap: 24 };
/** `todo`: renglones de «Tus pendientes»; va en la columna que quede más corta. @returns {{ trail: 'main'|'wide', feed: 'rail'|'wide', todo: 'main'|'rail' }} */
export function arrange({ courses, steps, trail, events, todo = 0 }) {
    const main = HEIGHT.stats + HEIGHT.gap + HEIGHT.courses + courses * HEIGHT.course + (steps ? HEIGHT.steps + HEIGHT.gap : 0);
    const rail = HEIGHT.week + HEIGHT.gap + HEIGHT.stamps;
    const tasks = todo ? HEIGHT.todo + todo * HEIGHT.task + HEIGHT.gap : 0;
    const feed = HEIGHT.gap + (events ? HEIGHT.feed + Math.min(events, 5) * HEIGHT.event : HEIGHT.feed + 165);
    const options = [['wide', 'wide'], ['wide', 'rail'], ...(trail ? [['main', 'wide'], ['main', 'rail']] : [])]
        .flatMap(([way, activity]) => (tasks ? ['main', 'rail'] : ['rail']).map((side) => ({
            trail: way, feed: activity, todo: side,
            gap: Math.abs(main + (way === 'main' ? HEIGHT.trail + HEIGHT.gap : 0) + (side === 'main' ? tasks : 0) - rail - (activity === 'rail' ? feed : 0) - (side === 'rail' ? tasks : 0))
        })));
    return options.sort((a, b) => a.gap - b.gap)[0];
}
