// Vistas de «Interesados → Boletín» y «Interesados → Programas pedidos».
import { esc, day, emailText, pill, plural } from '../core/format.js';
import { downloadMenu, empty, head, noMatches, person, rowMenu } from '../core/html.js';
import { filterBar, hasFilters, listUrl } from '../core/filters.js';
import { tr, named, pick } from '../core/language.js';
import { topics } from '../../js/posts.js';
import { countries } from '../../js/account-fields.js';

export const NEWSLETTER_FILTERS = ['ver', 'estado', 'q'];
// Interesados, Boletín y Programas pedidos comparten sección.
export const peopleTabs = (current) => `<nav class="adm-tabs" aria-label="${tr('Listas de interesados', 'Waitlist lists')}">${[['', tr('Interesados por curso', 'Course waitlist')], ['boletin', tr('Boletín', 'Newsletter')], ['programas', tr('Programas pedidos', 'Syllabus requests')]]
    .map(([ver, text]) => `<a href="${listUrl('interesados', { ver })}"${ver === current ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;

const countryIn = (code) => { const found = countries.find(([key]) => key === code); return found ? pick(found.slice(1)) : code; };
const interest = (topic) => (topics[topic] ? pick(topics[topic]) : '');
const mailto = (email) => `<a href="mailto:${esc(email)}">${emailText(email)}</a>`;
const search = (q, estado, ver, chips) => filterBar({ label: tr('Buscar', 'Search'), hint: tr('Nombre o correo', 'Name or email'), q, live: true, hidden: { ver, estado }, chips });

export function newsletterPage({ subscribers, filters = {}, exportUrl }) {
    const estado = filters.estado ?? '';
    const status = { '': 'active', bajas: 'left' }[estado] ?? 'active';
    const list = subscribers.filter((row) => row.status === status);
    const chip = (key, value, text) => ({ href: listUrl('interesados', { ver: 'boletin', estado: key, q: filters.q }), text, count: subscribers.filter((row) => row.status === value).length, on: status === value });
    const row = (item) => `<tr data-subscriber="${esc(item.id)}" data-search="${esc([item.name, item.email, item.profession].join(' '))}">
        <td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: item.name, note: mailto(item.email) })}</td>
        <td data-label="${tr('País y profesión', 'Country and profession')}">${esc([item.country && countryIn(item.country), item.profession].filter(Boolean).join(' · ')) || '—'}</td>
        <td data-label="${tr('Le interesa', 'Interested in')}">${esc(interest(item.interest)) || '—'}</td>
        <td data-label="${tr('Desde', 'Since')}">${day(item.created_at)}<br><span class="adm-muted adm-small">${item.source === 'syllabus' ? tr('Al pedir un programa', 'With a syllabus request') : 'Blog'}</span>${item.status === 'left' ? ` ${pill(tr('De baja', 'Unsubscribed'), '')}` : ''}</td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-status="${item.status === 'left' ? 'active' : 'left'}">${item.status === 'left' ? tr('Reactivar', 'Resubscribe') : tr('Dar de baja', 'Unsubscribe')}<span class="sr-only">: ${esc(item.name)}</span></button>${rowMenu(`suscrito-${item.id}`, item.name, `<button class="adm-btn danger" type="button" data-remove>${tr('Borrar', 'Delete')}</button>`)}</div></td></tr>`;
    return `${head(tr('Interesados', 'Waitlist'), tr('Quienes se suscribieron al boletín desde el blog. El sitio guarda la lista; el boletín se envía con la herramienta que elijas, subiendo esta descarga.', 'People who signed up for the newsletter on the blog. The site keeps the list; you send the newsletter with the tool you choose, by uploading this download.'),
        downloadMenu([{ kind: 'subscribers', name: tr('Suscritos', 'Subscribers'), file: tr('boletin', 'newsletter'), url: exportUrl, query: { status } }], tr('Solo quien aceptó recibirlo.', 'Only people who agreed to receive it.')))}
        ${peopleTabs('boletin')}
        ${subscribers.length ? search(filters.q ?? '', estado, 'boletin', [chip('', 'active', tr('Suscritos', 'Subscribed')), chip('bajas', 'left', tr('De baja', 'Unsubscribed'))]) : ''}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('País y profesión', 'Country and profession')}</th><th>${tr('Le interesa', 'Interested in')}</th><th>${tr('Desde', 'Since')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters({ estado, q: filters.q }) ? noMatches(5, '#/interesados?ver=boletin') : empty(tr('Todavía no hay suscritos. Aparecen cuando alguien llena el boletín en el blog.', 'There are no subscribers yet. They show up here when someone fills in the newsletter form on the blog.'), 5, { name: 'correos' })}
        </tbody></table></div>`;
}

export function syllabusPage({ syllabus, filters = {}, exportUrl }) {
    const row = (item) => `<tr data-syllabus="${esc(item.id)}" data-search="${esc([item.name, item.email, named(item, 'course_title')].join(' '))}">
        <td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: item.name, note: mailto(item.email) })}</td>
        <td data-label="${tr('Curso', 'Course')}">${esc(named(item, 'course_title'))}</td>
        <td data-label="${tr('Boletín', 'Newsletter')}">${item.marketing ? tr('También lo pidió', 'Also signed up') : tr('No: solo quería el programa', 'No: only wanted the syllabus')}</td>
        <td data-label="${tr('Fecha', 'Date')}">${day(item.created_at)}</td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><button class="adm-btn ghost sm" type="button" data-remove-syllabus>${tr('Borrar', 'Delete')}<span class="sr-only">: ${esc(item.name)}</span></button></td></tr>`;
    return `${head(tr('Interesados', 'Waitlist'), tr(`${plural(syllabus.length, 'persona descargó', 'personas descargaron')} el programa de un curso. Solo quien pidió el boletín aceptó recibir otros correos.`, `${plural(syllabus.length, 'person', 'people')} downloaded a course syllabus. Only those who asked for the newsletter agreed to get other emails.`),
        downloadMenu([{ kind: 'syllabus', name: tr('Programas pedidos', 'Syllabus requests'), file: tr('programas', 'syllabus-requests'), url: exportUrl }], tr('Todas las personas de la lista.', 'Everyone on the list.')))}
        ${peopleTabs('programas')}
        ${syllabus.length ? search(filters.q ?? '', '', 'programas', []) : ''}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('Curso', 'Course')}</th><th>${tr('Boletín', 'Newsletter')}</th><th>${tr('Fecha', 'Date')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${syllabus.length ? syllabus.map(row).join('') : empty(tr('Todavía nadie ha pedido un programa. Se pide con «Descargar el programa» en la página de un curso.', 'Nobody has requested a syllabus yet. People request it with “Download the syllabus” on a course page.'), 5, { name: 'cursos' })}
        </tbody></table></div>`;
}
