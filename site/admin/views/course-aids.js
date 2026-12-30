// Ayudas de la ficha del curso: la tarjeta como saldrá en el catálogo y el sendero con lo que falta para publicarlo.
import { adminAddress } from '../../js/addresses.js';
import { esc, money, courseState } from '../core/format.js';
import { icon } from '../core/icons.js';
import { tr, inLang } from '../core/language.js';
import { launchText } from '../../js/course-sale.js';
import { qualityOf } from '../../js/course-quality.js';

// ---------- Tarjeta del catálogo ----------

const LEVEL_NAMES = { Inicial: ['Inicial', 'Beginner'], Intermedio: ['Intermedio', 'Intermediate'], Avanzado: ['Avanzado', 'Advanced'] }; // como en la tarjeta del sitio
const amount = (value) => (value === '' || value === null || value === undefined ? null : Number(value));
const priceOf = (value) => (value === null ? tr('Por confirmar', 'To be confirmed') : value === 0 ? tr('Gratis', 'Free') : money(value));

// `values`: lo que hay en el formulario en este momento. `src`: la foto elegida. `lessons`: cuántas clases tiene.
export function catalogCard(values, { src = '', lessons = 0 } = {}) {
    const state = values.status || 'draft';
    const [price, early] = [amount(values.price), amount(values.early_price)];
    const label = { coming_soon: tr('Próximamente', 'Coming soon'), presale: 'Early Bird', published: tr('Disponible', 'Available') }[state];
    const title = inLang(values) || tr('Título del curso', 'Course title');
    const cost = state === 'presale' && early !== null ? `${esc(priceOf(early))}${price !== null ? ` <s>${esc(money(price))}</s>` : ''}` : esc(priceOf(price));
    const facts = `<ul><li>${esc(tr(...(LEVEL_NAMES[values.level] ?? ['Nivel por definir', 'Level to be defined'])))}</li><li>${lessons} ${lessons === 1 ? tr('clase', 'lesson') : tr('clases', 'lessons')}</li><li>${cost}</li></ul>`;
    const note = { draft: tr('Es un borrador: en el catálogo todavía no sale.', 'It’s a draft: the catalog doesn’t show it yet.'), archived: tr('Está archivado: en el catálogo no sale.', 'It’s archived: the catalog doesn’t show it.'), presale: values.launch_date ? tr(`Se abre el ${launchText(values.launch_date)}.`, `Opens on ${launchText(values.launch_date, 'en')}.`) : '' }[state] ?? '';
    return `<article class="cat-card"><figure>${src ? `<img src="${esc(src)}" alt="">` : ''}${label ? `<span class="cat-card-state${state === 'coming_soon' ? '' : ' is-on'}">${esc(label)}</span>` : ''}</figure>
        <div><h4>${esc(title)}</h4>${state === 'coming_soon' ? `<span class="cat-card-notify">${tr('Avísame', 'Notify me')}</span>` : facts}</div></article>${note ? `<p class="adm-muted adm-small">${esc(note)}</p>` : ''}`;
}
export const catalogPreview = (values, options) => `<aside class="cat-preview" aria-label="${tr('Vista previa de la tarjeta', 'Preview of the card')}"><span class="adm-label">${tr('Así sale en el catálogo', 'How the catalog shows it')}</span><div data-catalog-card data-lessons="${options.lessons ?? 0}">${catalogCard(values, options)}</div></aside>`;

// Los valores guardados de un curso, como los tendría su formulario.
export const cardValues = (course) => ({ ...course, status: course.status ? courseState(course) : 'draft' });

// ---------- Revisión de calidad ----------

const lacksIn = ({ count }) => (count ? tr(`Falta en ${count === 1 ? '1 clase' : `${count} clases`}`, `Missing in ${count === 1 ? '1 lesson' : `${count} lessons`}`) : tr('Falta', 'Missing'));
export const qualityName = (item) => tr(...item.name);
export function qualityCard(course, lessons, base) {
    if (course.status === 'archived') return '';
    const items = qualityOf(course, lessons);
    const done = items.filter((item) => item.done).length;
    return `<details class="adm-card course-quality" id="course-quality"${done === items.length || course.status === 'published' ? '' : ' open'}><summary><h2>${tr('Revisión de calidad', 'Quality review')}</h2><span class="adm-muted adm-small">${tr(`${done} de ${items.length} listos`, `${done} of ${items.length} done`)}</span></summary>
        <ul>${items.map((item) => (item.done ? `<li class="is-done">${icon('listo')}<span>${qualityName(item)}</span></li>` : `<li><a href="${adminAddress(`${base}?seccion=${item.part}`)}" data-goto="${item.part}">${qualityName(item)}</a><small>${lacksIn(item)}</small></li>`)).join('')}</ul></details>`;
}
// Lo que se pregunta al pasar un curso a «Disponible» con algo pendiente; vacío si no falta nada.
export const qualityQuestion = (course, lessons) => {
    const open = qualityOf(course, lessons).filter((item) => !item.done);
    return open.length ? tr(`Falta: ${open.map((item) => item.name[0].toLowerCase()).join('; ')}. ¿Publicarlo de todas formas?`, `Still missing: ${open.map((item) => item.name[1].toLowerCase()).join('; ')}. Publish it anyway?`) : '';
};

// ---------- Lo que falta, como un sendero ----------

// `lacks`: pendingDetail. Cada parada dice si está lista; la que falta lleva a su parte de la ficha. Es la misma lista de siempre,
// en el orden en que se prepara un curso.
export function courseStops(course, lacks, { canPrice = true } = {}) {
    const lack = (...keys) => lacks.find((item) => keys.includes(item.key));
    const translation = lack('ingles');
    const inTexts = translation?.part === 'textos' ? translation : null;
    const state = courseState(course);
    const noPrice = (course.price ?? null) === null;
    const stop = (part, name, missing, extra = {}) => ({ part, name, done: !missing, text: missing?.text ?? '', ...extra });
    return [
        stop('textos', tr('Textos', 'Texts'), inTexts),
        stop('portada', tr('Portada', 'Cover'), lack('portada')),
        stop('clases', tr('Clases', 'Lessons'), lack('clases') ?? (inTexts ? null : translation)),
        stop('clases', tr('Videos', 'Videos'), lack('video') ?? (lack('clases') ? { text: tr('Primero agrega las clases.', 'Add the lessons first.') } : null)),
        stop('publicacion', tr('Precio', 'Price'), lack('precio') ?? (noPrice && !canPrice && state !== 'coming_soon' ? { text: tr('Lo pone la administración.', 'An administrator sets it.') } : null), { theirs: !canPrice && noPrice }),
        stop('publicacion', state === 'coming_soon' ? tr('Anunciado', 'Announced') : tr('Publicado', 'Published'), lack('fecha') ?? (state === 'draft' ? { text: tr('Es un borrador. Cuando esté listo, cambia su estado.', 'It’s a draft. When it’s ready, change its status.') } : null))
    ];
}

export function courseTrail(course, lacks, { base, canPrice = true }) {
    if (course.status === 'archived') return '';
    const stops = courseStops(course, lacks, { canPrice });
    const open = stops.filter((stop) => !stop.done);
    if (!open.length) return '';
    const ready = open.length === 1 && course.status === 'draft' && open[0] === stops.at(-1);
    const title = ready ? tr('Listo para publicar', 'Ready to publish') : tr('Qué le falta', 'What’s missing');
    const item = (stop) => {
        const sign = `<span class="stop-sign" aria-hidden="true">${stop.done ? icon('listo') : ''}</span>`;
        const words = `<strong>${esc(stop.name)}</strong><small>${stop.done ? tr('Listo', 'Done') : esc(stop.text)}</small>`;
        return stop.done || stop.theirs ? `<li class="${stop.done ? 'is-done' : 'is-theirs'}"><span class="stop">${sign}<span>${words}</span></span></li>` : `<li class="is-open"><a class="stop" href="${adminAddress(`${base}?seccion=${stop.part}`)}" data-goto="${stop.part}">${sign}<span>${words}</span></a></li>`;
    };
    return `<section class="adm-card" id="course-lacks"><div class="adm-head"><h2>${title}</h2><p class="adm-muted adm-small">${tr(`${stops.length - open.length} de ${stops.length} listos`, `${stops.length - open.length} of ${stops.length} done`)}</p></div><ol class="course-trail">${stops.map(item).join('')}</ol></section>`;
}
