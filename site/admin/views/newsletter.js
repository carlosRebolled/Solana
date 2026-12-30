// Vistas de «Interesados → Boletín» y «Interesados → Programas pedidos».
import { esc, day, emailText, pill, plural, when } from '../core/format.js';
import { downloadMenu, empty, field, formFoot, head, noMatches, person, rowMenu, select } from '../core/html.js';
import { filterBar, hasFilters, listUrl } from '../core/filters.js';
import { tr, named, pick } from '../core/language.js';
import { topics } from '../../js/posts.js';
import { countries } from '../../js/account-fields.js';
import { INTEREST_LEVELS } from '../../js/interest-levels.js';

export const NEWSLETTER_FILTERS = ['ver', 'estado', 'q'];
// Interesados, Boletín y Programas pedidos comparten sección.
export const peopleTabs = (current) => `<nav class="adm-tabs" aria-label="${tr('Listas de interesados', 'Waitlist lists')}">${[['', tr('Interesados por curso', 'Course waitlist')], ['boletin', tr('Boletín', 'Newsletter')], ['programas', tr('Programas pedidos', 'Syllabus requests')]]
    .map(([ver, text]) => `<a href="${listUrl('interesados', { ver })}"${ver === current ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;

const countryIn = (code) => { const found = countries.find(([key]) => key === code); return found ? pick(found.slice(1)) : code; };
const interest = (topic) => (topics[topic] ? pick(topics[topic]) : '');
const mailto = (email) => `<a href="mailto:${esc(email)}">${emailText(email)}</a>`;
const search = (q, estado, ver, chips) => filterBar({ label: tr('Buscar', 'Search'), hint: tr('Nombre o correo', 'Name or email'), q, live: true, hidden: { ver, estado }, chips });

const people = (total) => plural(total, ...tr(['persona', 'personas'], ['person', 'people']));
// Aviso automático de cada artículo nuevo.
function automaticCard({ auto, ready }) {
    return `<section class="adm-card letter-auto" aria-labelledby="letter-auto-title"><div><h2 id="letter-auto-title">${tr('Correo automático de artículos nuevos', 'Automatic email for new articles')} ${pill(auto ? tr('Encendido', 'On') : tr('Apagado', 'Off'), auto ? 'ok' : '')}</h2>
        <p class="adm-muted">${auto ? tr('Cuando publicas un artículo en el blog, los suscritos reciben un correo con el título, el resumen y el enlace. Sale unos minutos después, por si necesitas corregirlo.', 'When you publish a blog article, subscribers get an email with its title, summary and link. It goes out a few minutes later, in case you need to fix something.') : tr('Los artículos nuevos no se avisan. Al encenderlo, cuentan los que publiques desde ese momento.', 'New articles aren’t announced. Once you turn it on, it covers the ones you publish from then on.')}</p>
        ${ready ? '' : `<p class="adm-note">${tr('Este servidor no envía correos automáticos: aquí no sale nada.', 'This server doesn’t send automatic emails: nothing goes out from here.')}</p>`}</div>
        <button class="adm-btn ghost" type="button" data-auto="${auto ? 'false' : 'true'}">${auto ? tr('Apagar', 'Turn off') : tr('Encender', 'Turn on')}</button></section>`;
}
function issueState(row) {
    if (row.canceled_at) return pill(tr('Detenido', 'Stopped'), '');
    return row.waiting ? pill(tr(`Enviando: faltan ${row.waiting}`, `Sending: ${row.waiting} to go`), 'warn') : pill(tr('Terminado', 'Finished'), 'ok');
}
// Lo enviado, de lo más nuevo a lo más viejo.
function issueList(issues) {
    const row = (item) => `<tr data-issue="${esc(item.id)}"><td class="is-main" data-label="${tr('Asunto', 'Subject')}"><strong>${esc(tr(item.subject_es, item.subject_en))}</strong><br><span class="adm-muted adm-small">${item.kind === 'post' ? tr('Automático: artículo nuevo', 'Automatic: new article') : esc([tr('Mensaje del equipo', 'Team message'), item.author_name].filter(Boolean).join(' · '))}</span></td>
        <td data-label="${tr('Para', 'To')}">${item.topic ? esc(interest(item.topic)) : tr('Todos los suscritos', 'All subscribers')}</td><td data-label="${tr('Fecha', 'Date')}">${when(item.created_at)}</td>
        <td data-label="${tr('Estado', 'Status')}">${issueState(item)}<br><span class="adm-muted adm-small">${tr(`${plural(item.sent, 'enviado', 'enviados')}`, `${item.sent} sent`)}${item.failed ? ` · ${tr(`${item.failed} sin enviar`, `${item.failed} not delivered`)}` : ''}</span></td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-see>${tr('Ver', 'View')}<span class="sr-only">: ${esc(tr(item.subject_es, item.subject_en))}</span></button>${item.waiting ? `<button class="adm-btn ghost sm" type="button" data-stop-issue>${tr('Detener', 'Stop')}<span class="sr-only">: ${esc(tr(item.subject_es, item.subject_en))}</span></button>` : ''}</div></td></tr>`;
    return `<h2 class="letter-title">${tr('Enviados', 'Sent')}</h2><div class="adm-table-wrap"><table class="adm-table stack" id="letter-issues"><thead><tr><th>${tr('Asunto', 'Subject')}</th><th>${tr('Para', 'To')}</th><th>${tr('Fecha', 'Date')}</th><th>${tr('Estado', 'Status')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>${issues.length ? issues.map(row).join('') : empty(tr('Todavía no se ha enviado nada a los suscritos.', 'Nothing has been sent to subscribers yet.'), 5, { name: 'correos' })}</tbody></table></div>`;
}

// Escribir a los suscritos. Cada quien lo recibe en su idioma; el que se deje vacío sale con el otro.
export function issueForm({ subscribers, demo = false }) {
    const active = subscribers.filter((row) => row.status === 'active');
    const groups = Object.keys(topics).map((key) => [key, active.filter((row) => row.interest === key).length]).filter(([, total]) => total);
    const texts = (language, name, required) => `${field(`subject_${language}`, `${tr('Asunto', 'Subject')} (${name})`, '', { required, wide: true, attrs: `maxlength="160" lang="${language}"` })}${field(`body_${language}`, `${tr('Mensaje', 'Message')} (${name})`, '', { type: 'textarea', required, wide: true, attrs: `maxlength="10000" rows="6" lang="${language}"` })}`;
    const spanish = active.filter((row) => row.language === 'es').length;
    return `<form novalidate class="adm-mailing"><h2>${tr('Escribir a los suscritos', 'Write to subscribers')}</h2>
        <div class="adm-form">${select('topic', tr('Para', 'To'), [['', `${tr('Todos los suscritos', 'All subscribers')} (${active.length})`], ...groups.map(([key, total]) => [key, `${tr('Le interesa', 'Interested in')}: ${interest(key)} (${total})`])], '', { wide: true })}${texts('en', tr('inglés', 'English'), true)}${texts('es', tr('español, opcional', 'Spanish, optional'), false)}</div>
        <p class="adm-muted adm-small">${tr(`Escribe {nombre} donde quieras el nombre de cada persona. El saludo, el nombre de la escuela y el enlace para darse de baja se agregan solos. ${spanish ? `${people(spanish)} lo ${spanish === 1 ? 'pidió' : 'pidieron'} en español.` : ''}`, `Write {name} where you want each person’s first name. The greeting, the school’s name and the unsubscribe link are added automatically. ${spanish ? `${people(spanish)} asked for it in Spanish.` : ''}`)}${demo ? ` ${tr('En la demostración no sale ningún correo.', 'In the demo no email is sent.')}` : ''}</p>
        ${formFoot(tr('Enviar', 'Send'))}</form>`;
}
export function issueDetail(item) {
    const text = (language, name) => `<section class="adm-mailing-mail"><h3>${name}</h3><div lang="${language}"><strong>${esc(item[`subject_${language}`])}</strong><p class="adm-pre">${esc(item[`body_${language}`])}</p></div></section>`;
    return `<div class="adm-mailing"><h2>${esc(tr(item.subject_es, item.subject_en))}</h2><div class="adm-mailing-mails">${text('en', tr('En inglés', 'In English'))}${text('es', tr('En español', 'In Spanish'))}</div><div class="adm-form-foot"><button class="adm-btn" type="button" data-close>${tr('Cerrar', 'Close')}</button></div></div>`;
}

export function newsletterPage({ subscribers, issues = [], auto = false, ready = false, filters = {}, exportUrl }) {
    const estado = filters.estado ?? '';
    const status = { '': 'active', bajas: 'left' }[estado] ?? 'active';
    const list = subscribers.filter((row) => row.status === status);
    const chip = (key, value, text) => ({ href: listUrl('interesados', { ver: 'boletin', estado: key, q: filters.q }), text, count: subscribers.filter((row) => row.status === value).length, on: status === value });
    const row = (item) => `<tr data-subscriber="${esc(item.id)}" data-search="${esc([item.name, item.email, item.profession].join(' '))}">
        <td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: item.name, href: item.user_id ? `#/people/${encodeURIComponent(item.user_id)}` : '', note: `${mailto(item.email)}${item.user_id ? ` ${pill(tr('Con cuenta', 'Has an account'), '')}` : ''}` })}</td>
        <td data-label="${tr('País y profesión', 'Country and profession')}">${esc([item.country && countryIn(item.country), item.profession].filter(Boolean).join(' · ')) || '—'}</td>
        <td data-label="${tr('Le interesa', 'Interested in')}">${esc(interest(item.interest)) || '—'}</td>
        <td data-label="${tr('Desde', 'Since')}">${day(item.created_at)}<br><span class="adm-muted adm-small">${item.source === 'syllabus' ? tr('Al pedir un programa', 'With a syllabus request') : 'Blog'}</span>${item.status === 'left' ? ` ${pill(tr('De baja', 'Unsubscribed'), '')}` : ''}</td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-status="${item.status === 'left' ? 'active' : 'left'}">${item.status === 'left' ? tr('Reactivar', 'Resubscribe') : tr('Dar de baja', 'Unsubscribe')}<span class="sr-only">: ${esc(item.name)}</span></button>${rowMenu(`suscrito-${item.id}`, item.name, `<button class="adm-btn ghost" type="button" data-write>${tr('Escribir un correo', 'Write an email')}</button><button class="adm-btn danger" type="button" data-remove>${tr('Borrar', 'Delete')}</button>`)}</div></td></tr>`;
    return `${head(tr('Interesados', 'Waitlist'), tr('Quienes se suscribieron al boletín. Aquí ves la lista, les escribes y eliges si cada artículo nuevo se les avisa solo.', 'People who signed up for the newsletter. See the list, write to them and choose whether each new article is announced automatically.'),
        (subscribers.some((item) => item.status === 'active') ? `<button class="adm-btn" type="button" data-write-all>${tr('Escribir a los suscritos', 'Write to subscribers')}</button>` : '') + downloadMenu([{ kind: 'subscribers', name: tr('Suscritos', 'Subscribers'), file: tr('boletin', 'newsletter'), url: exportUrl, query: { status } }], tr('Solo quien aceptó recibirlo.', 'Only people who agreed to receive it.')))}
        ${peopleTabs('boletin')}
        ${automaticCard({ auto, ready })}
        ${subscribers.length ? search(filters.q ?? '', estado, 'boletin', [chip('', 'active', tr('Suscritos', 'Subscribed')), chip('bajas', 'left', tr('De baja', 'Unsubscribed'))]) : ''}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('País y profesión', 'Country and profession')}</th><th>${tr('Le interesa', 'Interested in')}</th><th>${tr('Desde', 'Since')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters({ estado, q: filters.q }) ? noMatches(5, '#/waitlist?view=newsletter') : empty(tr('Todavía no hay suscritos. Aparecen cuando alguien llena el boletín en el blog.', 'There are no subscribers yet. They show up here when someone fills in the newsletter form on the blog.'), 5, { name: 'correos' })}
        </tbody></table></div>
        ${issueList(issues)}`;
}

// Los pedidos de antes no traen el grado de interés.
const interestText = (key) => { const level = INTEREST_LEVELS.find(([id]) => id === key); return level ? esc(tr(level[1], level[2])) : '—'; };

export function syllabusPage({ syllabus, filters = {}, exportUrl }) {
    const row = (item) => `<tr data-syllabus="${esc(item.id)}" data-search="${esc([item.name, item.email, item.profession, named(item, 'course_title')].join(' '))}">
        <td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: item.name, note: mailto(item.email) })}</td>
        <td data-label="${tr('Teléfono y profesión', 'Phone and profession')}">${esc(item.phone || tr('Sin teléfono', 'No phone'))}${item.profession ? `<br><span class="adm-muted adm-small">${esc(item.profession)}</span>` : ''}</td>
        <td data-label="${tr('Interés', 'Interest')}">${interestText(item.interest)}</td>
        <td data-label="${tr('Curso', 'Course')}">${esc(named(item, 'course_title'))}</td>
        <td data-label="${tr('Boletín', 'Newsletter')}">${item.marketing ? tr('También lo pidió', 'Also signed up') : tr('No: solo quería el programa', 'No: only wanted the syllabus')}</td>
        <td data-label="${tr('Fecha', 'Date')}">${day(item.created_at)}</td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><button class="adm-btn ghost sm" type="button" data-remove-syllabus>${tr('Borrar', 'Delete')}<span class="sr-only">: ${esc(item.name)}</span></button></td></tr>`;
    return `${head(tr('Interesados', 'Waitlist'), tr(`${plural(syllabus.length, 'persona descargó', 'personas descargaron')} el programa de un curso. Solo quien pidió el boletín aceptó recibir otros correos.`, `${plural(syllabus.length, 'person', 'people')} downloaded a course syllabus. Only those who asked for the newsletter agreed to get other emails.`),
        downloadMenu([{ kind: 'syllabus', name: tr('Programas pedidos', 'Syllabus requests'), file: tr('programas', 'syllabus-requests'), url: exportUrl }], tr('Todas las personas de la lista.', 'Everyone on the list.')))}
        ${peopleTabs('programas')}
        ${syllabus.length ? search(filters.q ?? '', '', 'programas', []) : ''}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Persona', 'Person')}</th><th>${tr('Teléfono y profesión', 'Phone and profession')}</th><th>${tr('Interés', 'Interest')}</th><th>${tr('Curso', 'Course')}</th><th>${tr('Boletín', 'Newsletter')}</th><th>${tr('Fecha', 'Date')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${syllabus.length ? syllabus.map(row).join('') : empty(tr('Todavía nadie ha pedido un programa. Se pide con «Descargar el programa» en la página de un curso.', 'Nobody has requested a syllabus yet. People request it with “Download the syllabus” on a course page.'), 7, { name: 'cursos' })}
        </tbody></table></div>`;
}
