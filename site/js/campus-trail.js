// Las rutas de la persona: qué curso sigue en cada una y el sendero con una estación por curso. Las rutas y su orden
// vienen del catálogo (data.js); aquí no se inventa ninguna.
import { tr, t, lang, esc, courseText, price } from './ui.js';
import { pathsForCourse, findCourse, isForSale, saleState } from './data.js';
import { inTeam } from './campus-space.js';
import { launchText } from './course-sale.js';

// El curso que sigue en cada ruta empezada: { path, course, after }. `after` es el curso propio que va antes.
// En el campus de un equipo no se ofrecen cursos: los pone la organización.
export function nextOnPaths(items) {
    if (inTeam()) return [];
    const list = items.flatMap((item) => pathsForCourse(item.id).map((path) => {
        const course = findCourse(path.courses[path.courses.indexOf(item.id) + 1]);
        return course && !course.archived && !items.some((entry) => entry.id === course.id) ? { path, course, after: item } : null;
    })).filter(Boolean);
    return list.filter((entry, index) => list.findIndex((other) => other.course.id === entry.course.id) === index);
}

// «Abre el 30 de enero de 2027 · $29 USD», «$39 USD» o «Próximamente».
export function saleSummary(course) {
    if (!isForSale(course)) return tr('Próximamente', 'Coming soon');
    const date = saleState(course) === 'presale' ? launchText(course.launchDate, lang()) : '';
    return [date && tr(`Abre el ${date}`, `Opens on ${date}`), price(course.price)].filter(Boolean).join(' · ');
}

// Rutas con algún curso de la persona y más de uno en el catálogo.
export function startedPaths(items) {
    const paths = [...new Map(items.flatMap((item) => pathsForCourse(item.id)).map((path) => [path.id, path])).values()];
    return paths.map((path) => ({ path, courses: path.courses.map(findCourse).filter((course) => course && !course.archived) })).filter(({ courses }) => courses.length > 1).slice(0, 3);
}

/**
 * «Tu sendero». Cada estación dice su estado con texto, no solo con el color y la línea.
 * `tools`: icon, opensText, doneOn(id) → fecha escrita en que se terminó (o vacío) y links { lesson(item), course(id) }.
 */
export function trailSection(items, { icon, opensText, doneOn, links }) {
    const paths = startedPaths(items);
    if (!paths.length) return '';
    const more = (href, text, name) => `<a class="campus-more" href="${href}">${text}<span class="sr-only">: ${esc(name)}</span></a>`;
    const trail = ({ path, courses }) => {
        const own = courses.map((course) => items.find((item) => item.id === course.id));
        const next = courses.find((course, index) => !own[index] && own.slice(0, index).some(Boolean));
        const here = own.find((item) => item && item.status !== 'done' && !opensText(item.course));
        const done = own.filter((item) => item?.status === 'done').length;
        const stop = (course, index) => {
            const item = own[index];
            const { title } = courseText(course);
            const opens = item && opensText(course);
            const state = item?.status === 'done' ? 'done' : item && item === here ? 'here' : item ? 'own' : course === next ? 'next' : 'later';
            const date = state === 'done' ? doneOn(course.id) : '';
            const text = {
                done: [tr('Completado', 'Completed'), date].filter(Boolean).join(' · '),
                here: item ? `${item.status === 'new' ? tr('Por empezar', 'Ready to start') : tr('En curso', 'In progress')} · ${tr(`${item.completed} de ${item.total} clases`, `${item.completed} of ${item.total} lessons`)}` : '',
                own: opens ? `${tr('Ya es tuyo', 'Already yours')} · ${opens}` : tr('Ya es tuyo', 'Already yours'),
                next: `${tr('Sigue', 'Next')} · ${saleSummary(course)}`, later: saleSummary(course)
            }[state];
            const link = state === 'done' ? more('#certificates', tr('Ver certificado', 'View certificate'), title)
                : item && !opens && item.total ? more(links.lesson(item), item.status === 'new' ? tr('Empezar', 'Start') : tr('Continuar', 'Continue'), title)
                    : more(links.course(course.id), item || state === 'later' ? tr('Ver temario', 'View syllabus') : tr('Ver curso', 'View course'), title);
            return `<li data-state="${state}"><span class="trail-stop" aria-hidden="true">${state === 'done' ? icon('tick') : index + 1}</span><div><strong>${esc(title)}</strong><small>${text}</small>${link}</div></li>`;
        };
        return `<div class="trail-path"><p class="muted campus-sub">${esc(t(path.title))} · ${tr(`${done} de ${courses.length} cursos`, `${done} of ${courses.length} courses`)}</p>
            <ol class="trail"${courses.length > 4 ? ' data-long' : ''} style="--stops:${courses.length}">${courses.map(stop).join('')}</ol></div>`;
    };
    return `<section class="campus-box home-trail" aria-labelledby="trail-title">
        <div class="campus-section-head is-tight"><h2 id="trail-title">${tr('Tu sendero', 'Your trail')}</h2><a class="campus-more" href="#catalog">${tr('Explorar el catálogo', 'Browse the catalog')} ${icon('arrow')}</a></div>
        ${paths.map(trail).join('')}
    </section>`;
}
