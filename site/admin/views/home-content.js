// Vistas de «Textos del sitio → Preguntas» y «→ Testimonios»: la lista ordenada, la ventana para editar y cómo se ve en la portada.
import { esc, pill, plural } from '../core/format.js';
import { check, emptyArt, field, head } from '../core/html.js';
import { listUrl } from '../core/filters.js';
import { tr, lang } from '../core/language.js';
import { MAX_QUESTIONS, MAX_TESTIMONIALS, faqHtml } from '../../js/home-content.js';

// Las tres pestañas de «Textos del sitio».
export const textTabs = (current) => `<nav class="adm-tabs" aria-label="${tr('Qué cambiar', 'What to change')}">${[['', tr('Textos', 'Texts')], ['preguntas', tr('Preguntas', 'Questions')], ['testimonios', tr('Testimonios', 'Testimonials')]]
    .map(([ver, text]) => `<a href="${listUrl('textos', { ver })}"${ver === current ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;

const both = (value) => [tr(value.es, value.en), tr(value.en, value.es)];
const other = tr('en', 'es');
const chevron = (up) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${up ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// Lo que cambia entre preguntas y testimonios.
export const KINDS = {
    preguntas: {
        key: 'faq', max: MAX_QUESTIONS, min: 1, count: (n) => plural(n, ...tr(['pregunta', 'preguntas'], ['question', 'questions'])), title: tr('Preguntas de la portada', 'Home page questions'), link: './#questions',
        lead: tr('Se leen en la portada, también sin JavaScript, y las entienden los buscadores. No salen en la página de cada curso.', 'They show on the home page, even without JavaScript, and search engines understand them. They don’t show on course pages.'),
        add: tr('Agregar pregunta', 'Add a question'), name: (item) => tr(item.q.es, item.q.en), main: (item) => item.q, detail: (item) => item.a,
        marks: (item) => (item.soon ? pill(tr('Cambia con los pagos apagados', 'Changes while payments are off')) : ''),
        restore: tr('Se quitan tus cambios y vuelven las preguntas con que se hizo el sitio.', 'Your changes are removed and the questions the site was built with come back.')
    },
    testimonios: {
        key: 'testimonials', max: MAX_TESTIMONIALS, min: 0, count: (n) => plural(n, ...tr(['testimonio', 'testimonios'], ['testimonial', 'testimonials'])), title: tr('Testimonios de la portada', 'Home page testimonials'), link: './#testimonials',
        lead: tr('Los de ejemplo lo dicen en su tarjeta. Cuando hay uno real, o una opinión publicada, los de ejemplo dejan de salir.', 'Samples say so on their card. Once there is a real one, or a published review, the samples stop showing.'),
        add: tr('Agregar testimonio', 'Add a testimonial'), name: (item) => tr(item.who.es, item.who.en), main: (item) => item.quote, detail: (item) => ({ es: [item.who.es, item.context.es].filter(Boolean).join(' · '), en: [item.who.en, item.context.en].filter(Boolean).join(' · ') }),
        marks: (item) => (item.example ? pill(tr('Ejemplo', 'Example')) : pill(tr('Persona real', 'Real person'), 'ok')),
        restore: tr('Se quitan tus cambios y vuelven los testimonios de ejemplo del sitio.', 'Your changes are removed and the site’s sample testimonials come back.')
    }
};

function row(item, index, total, kind) {
    const [[main, mainOther], [detail]] = [both(kind.main(item)), both(kind.detail(item))];
    const name = esc(kind.name(item));
    const move = (step, text, off) => `<button class="adm-btn ghost sm adm-move" type="button" data-move="${step}" aria-label="${text}: ${name}"${off ? ' disabled' : ''}>${chevron(step < 0)}</button>`;
    return `<li class="adm-home-item" data-index="${index}"><div class="adm-home-move">${move(-1, tr('Subir', 'Move up'), !index)}${move(1, tr('Bajar', 'Move down'), index === total - 1)}</div>
        <div class="adm-home-text"><strong>${esc(main)}</strong><p>${esc(detail)}</p><p class="adm-muted adm-small" lang="${other}">${esc(mainOther)}</p>${kind.marks(item)}</div>
        <div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit aria-label="${tr('Editar', 'Edit')}: ${name}">${tr('Editar', 'Edit')}</button><button class="adm-btn danger sm" type="button" data-remove aria-label="${tr('Quitar', 'Remove')}: ${name}"${total <= kind.min ? ' disabled' : ''}>${tr('Quitar', 'Remove')}</button></div></li>`;
}

// Una tarjeta como la de la portada (los colores están en admin-portada.css).
const quoteCard = (item, language, index = 0) => `<li class="adm-quote-card" data-tone="${(index % 4) + 1}" lang="${language}">${item.example ? `<span class="adm-quote-badge">${language === 'en' ? 'Example' : 'Ejemplo'}</span>` : ''}<p>${esc(item.quote[language])}</p><strong>${esc(item.who[language])}</strong>${item.context[language] ? `<small>${esc(item.context[language])}</small>` : ''}</li>`;

// Cómo queda en el sitio, en un idioma. `paySoon`: con los pagos apagados.
export function preview(section, items, { language = lang(), paySoon = false } = {}) {
    if (section === 'preguntas') return `<div class="adm-faq" lang="${language}">${faqHtml(items, { lang: language, paySoon })}</div>`;
    const shown = items.some((item) => !item.example) ? items.filter((item) => !item.example) : items;
    return shown.length ? `<ul class="adm-quote-cards">${shown.map((item, index) => quoteCard(item, language, index)).join('')}</ul>` : `<p class="adm-muted">${tr('Sin testimonios, esa parte de la portada no se muestra.', 'With no testimonials, that part of the home page is hidden.')}</p>`;
}

const toggle = (name, options, value) => `<div class="adm-toggle" role="group" aria-label="${name}">${options.map(([key, text]) => `<button class="adm-btn ghost sm" type="button" data-look="${key}" aria-pressed="${key === value}">${text}</button>`).join('')}</div>`;

// `published`: cuántas opiniones están publicadas (con alguna, los testimonios de ejemplo no salen).
export function homeListPage({ section, items, changed, look = lang(), paySoon = false, published = 0, demo = false }) {
    const kind = KINDS[section];
    const full = items.length >= kind.max;
    const samplesOff = section === 'testimonios' && published > 0;
    return `${head(tr('Textos del sitio', 'Site texts'), demo ? tr('Demostración: lo que cambies aquí se guarda en este navegador y no se ve en el sitio.', 'Demo: what you change here is saved in this browser and does not appear on the site.') : tr('Lo que cambies se ve en el sitio en menos de un minuto.', 'Your changes appear on the site in less than a minute.'))}
        ${textTabs(section)}
        <div class="adm-home-layout"><section class="adm-card" id="home-list"><div class="adm-home-head"><div><h2>${kind.title}</h2><p class="adm-muted adm-small">${kind.lead}</p></div></div>
            ${samplesOff ? `<p class="adm-note">${tr(`La portada muestra ${plural(published, 'opinión publicada', 'opiniones publicadas')}, así que los testimonios de ejemplo no salen.`, `The home page shows ${plural(published, 'published review', 'published reviews')}, so sample testimonials don’t show.`)} <a href="${listUrl('mensajes', { ver: 'opiniones', estado: 'publicadas' })}">${tr('Ver las opiniones', 'See the reviews')}</a></p>` : ''}
            ${items.length ? `<ol class="adm-home-list">${items.map((item, index) => row(item, index, items.length, kind)).join('')}</ol>` : `<div class="adm-empty">${emptyArt('textos')}<p>${tr('No hay testimonios: esa parte de la portada no se muestra.', 'There are no testimonials: that part of the home page is hidden.')}</p></div>`}
            <div class="adm-home-foot"><p class="adm-muted adm-small" role="status">${kind.count(items.length)} · ${changed ? tr('cambiadas por el equipo', 'changed by the team') : tr('como vienen en el sitio', 'as they come with the site')}${full ? ` · ${tr('no caben más', 'no room for more')}` : ''}</p>
                ${changed ? `<button class="adm-btn ghost" type="button" data-restore>${tr('Volver a los originales', 'Restore the originals')}</button>` : ''}<button class="adm-btn" type="button" data-add${full ? ' disabled' : ''}>${kind.add}</button></div></section>
        <section class="adm-card adm-home-preview" id="home-preview" aria-labelledby="home-preview-title"><div class="adm-home-head"><h2 id="home-preview-title">${tr('Así se ve en la portada', 'How it looks on the home page')}</h2><a class="adm-link adm-small" href="${kind.link}" target="_blank" rel="noopener">${tr('Ver la página', 'View page')} ↗</a></div>
            <div class="adm-home-looks">${toggle(tr('Idioma de la vista previa', 'Preview language'), [['en', tr('Inglés', 'English')], ['es', tr('Español', 'Spanish')]], look)}${section === 'preguntas' && items.some((item) => item.soon) ? `<label class="adm-check"><input type="checkbox" data-pay-soon${paySoon ? ' checked' : ''}><span>${tr('Con los pagos apagados', 'With payments off')}</span></label>` : ''}</div>
            ${preview(section, items, { language: look, paySoon })}</section></div>`;
}

const area = (name, label, value, max, rows, extra = {}) => field(name, label, value ?? '', { type: 'textarea', wide: true, attrs: `maxlength="${max}" rows="${rows}" lang="${name.slice(-2)}"${extra.focus ? ' autofocus' : ''}`, required: extra.required, help: extra.help ?? '' });
const EN = tr('inglés', 'English');
const ES = tr('español', 'Spanish');
const COPY = tr('Si lo dejas vacío, se usa el inglés.', 'If you leave it empty, the English text is used.');

// Primero el inglés, el idioma principal. `item` null: es nuevo.
export function homeItemForm(section, item) {
    const kind = KINDS[section];
    const value = (key, language) => item?.[key]?.[language] ?? '';
    const pair = (key, label, max, rows, extra = {}) => `${area(`${key}_en`, `${label} (${EN})`, value(key, 'en'), max, rows, extra)}${area(`${key}_es`, `${label} (${ES})`, value(key, 'es'), max, rows, { help: extra.copy ?? COPY })}`;
    const line = (key, label, max, required) => `${field(`${key}_en`, `${label} (${EN})`, value(key, 'en'), { required, attrs: `maxlength="${max}" lang="en"` })}${field(`${key}_es`, `${label} (${ES})`, value(key, 'es'), { attrs: `maxlength="${max}" lang="es"`, help: COPY })}`;
    const fields = section === 'preguntas'
        ? `${line('q', tr('Pregunta', 'Question'), 200, true)}${pair('a', tr('Respuesta', 'Answer'), 1000, 4, { required: true })}
            <details class="adm-optional wide"${item?.soon ? ' open' : ''}><summary>${tr('Otra respuesta mientras los pagos estén apagados (opcional)', 'A different answer while payments are off (optional)')}</summary><div class="adm-form">${pair('soon', tr('Respuesta con los pagos apagados', 'Answer while payments are off'), 1000, 3, { help: tr('Vacía: se usa siempre la de arriba.', 'Empty: the one above is always used.'), copy: '' })}</div></details>`
        : `${pair('quote', tr('Lo que dice', 'What they say'), 400, 3, { required: true })}${line('who', tr('Quién lo dice', 'Who says it'), 80, true)}${line('context', tr('De dónde (opcional)', 'Where from (optional)'), 80, false)}
            <div class="wide">${check('real', tr('Es de una persona real que dio permiso para publicarlo', 'It’s from a real person who gave permission to publish it'), item ? !item.example : false)}<small class="adm-muted">${tr('Sin marcar, la tarjeta dice «Ejemplo».', 'If you don’t tick it, the card says “Example”.')}</small></div>`;
    return `<form novalidate class="adm-home-form"><h2>${item ? `${tr('Editar', 'Edit')}: ${esc(kind.name(item))}` : kind.add}</h2><div class="adm-form">${fields}</div>
        <section class="adm-home-live" aria-label="${tr('Vista previa', 'Preview')}"><h3>${tr('Vista previa', 'Preview')}</h3><div data-live></div></section>
        <div class="adm-form-foot"><p class="adm-error" role="alert"></p><button class="adm-btn ghost" type="button" data-close>${tr('Cancelar', 'Cancel')}</button><button class="adm-btn" type="submit">${tr('Guardar', 'Save')}</button></div></form>`;
}

// De los campos de la ventana a lo que se guarda. El idioma que falta copia al otro, igual que en el servidor.
export function homeItem(section, values) {
    const text = (key) => { const [en, es] = [values[`${key}_en`].trim(), values[`${key}_es`].trim()]; return { es: es || en, en: en || es }; };
    if (section === 'testimonios') return { quote: text('quote'), who: text('who'), context: text('context'), example: !values.real };
    const soon = text('soon');
    return { q: text('q'), a: text('a'), soon: soon.en ? soon : null };
}

// La vista previa de la ventana: lo que se está escribiendo, en los dos idiomas.
export const livePreview = (section, item) => ['en', 'es'].map((language) => `<div><p class="adm-muted adm-small">${language === 'en' ? tr('Inglés', 'English') : tr('Español', 'Spanish')}</p>${preview(section, [item], { language })}${item.soon ? `<p class="adm-muted adm-small">${tr('Con los pagos apagados', 'With payments off')}</p>${preview(section, [item], { language, paySoon: true })}` : ''}</div>`).join('');
