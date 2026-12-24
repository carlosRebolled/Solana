// Vistas de «Mensajes → Opiniones»: lo que dicen quienes terminan un curso y cuáles salen en la portada.
import { esc, when, day, pill, plural } from '../core/format.js';
import { avatar, emptyArt, head, pager } from '../core/html.js';
import { filterBar, filterSelect, filterSummary, hasFilters, listUrl, searchLabel } from '../core/filters.js';
import { tr, named, lang, locale } from '../core/language.js';

export const REVIEW_FILTERS = ['ver', 'estado', 'curso', 'q'];
// Filtros rápidos: [dirección, vista en el servidor, nombre]. El primero es el de entrada.
const VIEWS = [
    ['', 'pending', tr('Por revisar', 'To review')], ['publicadas', 'published', tr('En la portada', 'On the home page')], ['retiradas', 'hidden', tr('No publicadas', 'Not published')],
    ['privadas', 'private', tr('Solo para el equipo', 'Team only')], ['todas', '', tr('Todas', 'All')]
];
const viewOf = (slug) => VIEWS.find(([key]) => key === slug) ?? VIEWS[0];
export const reviewQuery = ({ estado, curso, q }) => ({ view: viewOf(estado)[1], course: curso, q });

// Mensajes y Opiniones comparten sección: estas son sus dos pestañas.
export const messageTabs = (current) => `<nav class="adm-tabs" aria-label="${tr('Mensajes y opiniones', 'Messages and reviews')}">${[['', tr('Mensajes', 'Messages')], ['opiniones', tr('Opiniones de cursos', 'Course reviews')]]
    .map(([ver, text]) => `<a href="${listUrl('mensajes', { ver })}"${ver === current ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8Z"/></svg>';
export const stars = (rating) => `<span class="adm-stars" role="img" aria-label="${tr(`${rating} de 5 estrellas`, `${rating} out of 5 stars`)}">${[1, 2, 3, 4, 5].map((n) => `<i${n <= rating ? ' class="is-on"' : ''}>${STAR}</i>`).join('')}</span>`;

export const reviewState = (review) => (!review.publish_ok ? 'private' : review.status === 'new' ? 'pending' : review.status);
const PILLS = { pending: [tr('Por revisar', 'To review'), 'warn'], published: [tr('En la portada', 'On the home page'), 'ok'], hidden: [tr('No publicada', 'Not published'), ''], private: [tr('Solo para el equipo', 'Team only'), ''] };
const signature = (review) => review.signed_as || tr('Estudiante de Solara', 'Solara student');

function decision(review) {
    if (!review.publish_ok) return tr('No dio permiso para publicarla.', 'They didn’t give permission to publish it.');
    if (!review.decided_at) return tr(`Dio permiso para publicarla firmada como «${signature(review)}».`, `They gave permission to publish it signed as “${signature(review)}”.`);
    const by = review.decider ? tr(`por ${review.decider} `, `by ${review.decider} `) : '';
    return review.status === 'published' ? tr(`Publicada ${by}el ${when(review.decided_at)}, firmada como «${signature(review)}».`, `Published ${by}on ${when(review.decided_at)}, signed as “${signature(review)}”.`)
        : tr(`Decidido ${by}el ${when(review.decided_at)}. Dio permiso para firmarla como «${signature(review)}».`, `Decided ${by}on ${when(review.decided_at)}. They gave permission to sign it as “${signature(review)}”.`);
}

function buttons(review, canPublish) {
    const state = reviewState(review);
    if (state === 'private') return '';
    if (!canPublish) return state === 'pending' ? `<p class="adm-muted adm-small">${tr('La publica la administración.', 'An administrator publishes it.')}</p>` : '';
    const button = (status, text, tone = '') => `<button class="adm-btn${tone}" type="button" data-decide="${status}">${text}<span class="sr-only">: ${esc(review.name)}</span></button>`;
    return `<div class="adm-actions">${state === 'published' ? button('hidden', tr('Retirar de la portada', 'Take off the home page'), ' ghost') : `${button('published', tr('Publicar en la portada', 'Publish on the home page'))}${state === 'pending' ? button('hidden', tr('No publicar', 'Don’t publish'), ' ghost') : ''}`}</div>`;
}

export const reviewCard = (review, { canPublish = false } = {}) => `<li class="adm-card adm-review" data-id="${esc(review.id)}">
    <header>${avatar(review.name)}<div><strong>${review.user_id ? `<a href="#/personas/${encodeURIComponent(review.user_id)}">${esc(review.name)}</a>` : esc(review.name)}</strong><span class="adm-muted adm-small">${esc(named(review, 'course_title'))} · <time datetime="${esc(review.updated_at)}">${day(review.updated_at)}</time></span></div>${pill(...PILLS[reviewState(review)])}</header>
    ${stars(review.rating)}<blockquote class="adm-pre" lang="${esc(review.language)}">${esc(review.body)}</blockquote>
    <p class="adm-muted adm-small">${esc(decision(review))}${review.language === lang() ? '' : ` ${tr('Escrita en inglés: se publica en el idioma en que la escribió.', 'Written in Spanish: it’s published in the language they wrote it in.')}`}${review.rewarded && review.publish_ok ? ` ${tr('Sumó créditos por opinar: la portada lo dice.', 'They earned credits for the review: the home page says so.')}` : ''}</p>
    ${buttons(review, canPublish)}</li>`;

const NONE = {
    '': tr('No hay opiniones por revisar.', 'There are no reviews to check.'), publicadas: tr('Todavía no hay opiniones en la portada. Mientras tanto se ven los testimonios de ejemplo.', 'There are no reviews on the home page yet. Until then it shows the sample testimonials.'),
    retiradas: tr('No hay opiniones sin publicar.', 'There are no unpublished reviews.'), privadas: tr('No hay opiniones solo para el equipo.', 'There are no team-only reviews.'), todas: tr('Todavía nadie ha opinado. Las opiniones llegan cuando alguien termina un curso.', 'Nobody has left a review yet. Reviews arrive when someone finishes a course.')
};

// Nota media de cada curso. Es para el equipo: en la ficha del curso no sale.
const averages = (courses) => (courses.length ? `<section class="adm-card adm-averages"><h2>${tr('Nota media de cada curso', 'Average rating by course')}</h2><p class="adm-muted adm-small">${tr('Cuenta todas las opiniones. Solo la ve el equipo.', 'It counts every review. Only the team sees it.')}</p>
    <ul class="adm-list">${courses.map((course) => `<li><a href="${esc(listUrl('mensajes', { ver: 'opiniones', estado: 'todas', curso: course.id }))}">${esc(tr(course.title_es, course.title_en || course.title_es))}</a><strong>${new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(course.average)} <span class="adm-muted adm-small">(${plural(course.total, ...tr(['opinión', 'opiniones'], ['review', 'reviews']))})</span></strong></li>`).join('')}</ul></section>` : '');

export function reviewsPage({ data, filters, canPublish = false, demo = false }) {
    const view = viewOf(filters.estado)[0];
    const kept = { ...filters, ver: 'opiniones', estado: view };
    const searching = hasFilters({ curso: filters.curso, q: filters.q });
    const title = (course) => tr(course.title_es, course.title_en || course.title_es);
    return `${head(tr('Mensajes', 'Messages'), demo ? tr('Demostración: publicar una opinión aquí no cambia la portada de este sitio.', 'Demo: publishing a review here doesn’t change this site’s home page.') : tr('Lo que dice quien termina un curso. En la portada salen las que tú publiques, con el permiso y la firma que eligió cada persona.', 'What people say when they finish a course. The home page shows the ones you publish, with the permission and signature each person chose.'))}
        ${messageTabs('opiniones')}
        ${filterBar({ label: tr('Buscar en las opiniones', 'Search reviews'), hint: tr('Nombre, curso o texto', 'Name, course or text'), q: filters.q, hidden: { ver: 'opiniones', estado: view },
        chips: VIEWS.map(([estado, key, text]) => ({ href: listUrl('mensajes', { ...kept, estado }), text, count: data.counts[key || 'total'], on: estado === view })),
        selects: data.courses.length > 1 || filters.curso ? filterSelect('curso', tr('Curso', 'Course'), [['', tr('Todos', 'All')], ...data.courses.map((course) => [course.id, title(course)])], filters.curso) : '' })}
        ${filterSummary({ section: 'mensajes', filters: kept, total: data.total, page: data.page, pageSize: data.pageSize, one: tr('opinión', 'review'), many: tr('opiniones', 'reviews'), labels: { q: searchLabel, curso: (value) => title(data.courses.find((course) => course.id === value) ?? { title_es: value }) } })}
        <div class="adm-review-layout">${data.reviews.length ? `<ul class="adm-reviews">${data.reviews.map((review) => reviewCard(review, { canPublish })).join('')}</ul>`
        : `<div class="adm-card adm-empty">${emptyArt(searching ? 'buscar' : 'mensajes')}<p>${searching ? tr('Nada coincide con estos filtros.', 'Nothing matches these filters.') : NONE[view]}</p>${searching ? `<a class="adm-btn ghost sm" href="${esc(listUrl('mensajes', { ver: 'opiniones', estado: view }))}">${tr('Quitar filtros', 'Clear filters')}</a>` : ''}</div>`}${averages(data.courses)}</div>
        ${pager(data, listUrl('mensajes', kept))}`;
}
