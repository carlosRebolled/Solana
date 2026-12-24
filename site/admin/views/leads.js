// Vistas de interesados: personas que tocaron «Avísame» en un curso Próximamente, y su Excel.
import { esc, clock, day, emailText, pill, plural } from '../core/format.js';
import { head, empty, noMatches, csvLink, person, rowMenu } from '../core/html.js';
import { exportLabel, filterBar, filterCheck, filterSelect, filterSummary, hasFilters, listUrl } from '../core/filters.js';
import { tr, named, locale } from '../core/language.js';
import { schoolToday } from '../../js/course-sale.js';

const language = (code) => (code === 'en' ? tr('Inglés', 'English') : tr('Español', 'Spanish'));

// `notified_at`: cuándo se le escribió para decirle que el curso ya está disponible (null = falta).
const notifyButton = (lead) => (lead.notified_at === undefined ? ''
    : `<button class="adm-btn ghost sm" type="button" data-notify aria-label="${lead.notified_at ? tr(`Quitar marca de avisado a ${esc(lead.name)}`, `Remove mark: ${esc(lead.name)} was notified`) : tr(`Marcar avisado a ${esc(lead.name)}`, `Mark notified: ${esc(lead.name)}`)}">${lead.notified_at ? tr('Quitar marca', 'Remove mark') : tr('Marcar avisado', 'Mark notified')}</button>`);

// Texto con que se abre la ventana para escribirle, en el idioma de la persona y no en el del panel. Solo dice que el curso ya se puede comprar si es cierto (`onSale`).
export function leadMail(lead, { onSale, link = '' }) {
    const first = lead.name.trim().split(/\s+/)[0];
    const english = lead.course_title_en || lead.course_title;
    if (lead.language === 'en') return { subject: `About “${english}”`, body: `Hi ${first},\n\n${onSale ? `You asked us to let you know when “${english}” was available. You can get it now.${link ? `\n\n${link}` : ''}` : ''}` };
    return { subject: `Sobre «${lead.course_title}»`, body: `Hola, ${first}:\n\n${onSale ? `Nos pediste que te avisáramos cuando «${lead.course_title}» estuviera disponible. Ya lo puedes comprar.${link ? `\n\n${link}` : ''}` : ''}` };
}

// Correos de quienes faltan por avisar, sin repetir: ni avisados ni con el curso ya comprado.
export const pendingEmails = (leads, course = '') => [...new Set(leads.filter((lead) => (!course || lead.course_id === course) && !lead.notified_at && !lead.enrolled).map((lead) => lead.email.toLowerCase()))];

// Filtros de Interesados, con el nombre que llevan en la dirección. `leadQuery` los pasa a los del servidor (la descarga).
export const LEAD_FILTERS = ['estado', 'curso', 'idioma', 'novedades', 'q'];
export const leadQuery = (filters) => ({ q: filters.q, course: filters.curso, status: { 'por-avisar': 'pending', avisados: 'notified', compraron: 'enrolled' }[filters.estado] ?? '', language: filters.idioma, marketing: filters.novedades });
const stateOf = (lead) => (lead.enrolled ? 'compraron' : lead.notified_at ? 'avisados' : 'por-avisar');
// Los que cumplen los filtros (menos el texto, que filtra las filas al escribir).
export const leadsShown = (leads, { estado = '', curso = '', idioma = '', novedades = '' } = {}) => leads.filter((lead) => (!estado || stateOf(lead) === estado) && (!curso || lead.course_id === curso) && (!idioma || lead.language === idioma) && (!novedades || lead.marketing_opt_in));
const STATE_CHIPS = [['', tr('Todos', 'All')], ['por-avisar', tr('Por avisar', 'To notify')], ['avisados', tr('Avisados', 'Notified')], ['compraron', tr('Ya tienen el curso', 'Already have the course')]];
const STATE_PILL = { compraron: [tr('Ya tiene el curso', 'Already has the course'), 'ok'], avisados: [tr('Avisado', 'Notified'), 'info'], 'por-avisar': [tr('Por avisar', 'To notify'), 'warn'] };

// Acciones sobre las filas marcadas. `copied`: cuántos correos se acaban de copiar (ofrece marcarlos de una vez).
export function leadsBulk({ picked = 0, shown = 0, pending = 0, copied = 0, canNotify = false }) {
    if (!shown) return '<div id="leads-bulk"></div>';
    const marked = picked ? `<p><strong>${plural(picked, ...tr(['persona marcada', 'personas marcadas'], ['person selected', 'people selected']))}</strong></p><button class="adm-btn sm" type="button" data-bulk="true">${tr('Marcar como avisadas', 'Mark as notified')}</button><button class="adm-btn ghost sm" type="button" data-bulk="false">${tr('Quitar la marca de avisadas', 'Remove the notified mark')}</button><button class="adm-btn ghost sm" type="button" data-pick="none">${tr('No marcar ninguna', 'Clear the selection')}</button>` : '';
    const notify = canNotify && pending ? `<button class="adm-btn sm" type="button" data-notify-all>${tr('Avisar a todos los pendientes', 'Notify everyone waiting')}</button>` : '';
    const copy = pending ? `<button class="adm-btn ghost sm" type="button" data-copy-emails>${tr(`Copiar ${plural(pending, 'correo', 'correos')} por avisar`, `Copy ${plural(pending, 'email address', 'email addresses')} to notify`)}</button>` : '';
    const after = copied ? `<p>${tr('Pégalos en «CCO» para que nadie vea los correos de las demás personas.', 'Paste them in “BCC” so nobody sees the other people’s email addresses.')}</p><button class="adm-btn sm" type="button" data-bulk-copied>${tr(`Ya les escribí: marcar ${copied === 1 ? 'a esta persona como avisada' : `a estas ${copied} como avisadas`}`, `I’ve written to them: mark ${copied === 1 ? 'this person' : `these ${copied} people`} as notified`)}</button>` : '';
    return `<div id="leads-bulk" class="adm-bulk${picked ? ' is-on' : ''}" role="group" aria-label="${tr('Acciones para varias personas', 'Actions for several people')}">${marked || `<button class="adm-btn ghost sm" type="button" data-pick="all">${tr(`Marcar ${shown === 1 ? 'la que se ve' : `las ${shown} que se ven`}`, `Select ${shown === 1 ? 'the one shown' : `the ${shown} shown`}`)}</button>${notify}${copy}${after}`}</div>`;
}

// `course`: identificador del curso para filtrar ('' = todos). `picked`: identificadores de las filas marcadas. `total`: cuántos
// hay en la base (la lista trae hasta 5 000).
import { peopleTabs } from './newsletter.js';

export function leadsPage({ leads, course = '', filters: given = {}, exportUrl, canMail = false, picked = new Set(), copied = 0, total = leads.length, paymentsOpen = true }) {
    const filters = { estado: '', curso: course, idioma: '', novedades: '', q: '', ...given };
    const courses = [...new Map(leads.map((lead) => [lead.course_id, named(lead, 'course_title')]))].sort((a, b) => a[1].localeCompare(b[1], locale()));
    const list = leadsShown(leads, filters);
    // Cada cuenta va con los demás filtros puestos: al tocar la ficha se ven justo esas personas.
    const count = (change) => leadsShown(leads, { ...filters, ...change }).length;
    const row = (lead) => {
        const [text, tone] = STATE_PILL[stateOf(lead)];
        const course = esc(named(lead, 'course_title'));
        return `<tr data-lead="${esc(lead.id)}" data-search="${esc([lead.name, lead.email, lead.phone, named(lead, 'course_title')].join(' '))}"><td class="is-check"><input type="checkbox" data-pick-one aria-label="${tr('Marcar a', 'Select')} ${esc(lead.name)}, ${course}"${picked.has(String(lead.id)) ? ' checked' : ''}></td>
            <td class="is-main" data-label="${tr('Persona', 'Person')}">${person({ name: lead.name, note: `<a href="mailto:${esc(lead.email)}">${emailText(lead.email)}</a>${lead.phone ? `<br><span class="sr-only">${tr('Teléfono', 'Phone')}: </span><span class="nowrap">${esc(lead.phone)}</span>` : ''}${lead.previous_contact ? `<br>${tr('Antes escribió como', 'Previously signed up as')}: ${esc(lead.previous_contact)}` : ''}` })}</td>
            <td data-label="${tr('Curso', 'Course')}">${course}</td>
            <td class="is-state" data-label="${tr('Estado', 'Status')}">${pill(text, tone)}${lead.notified_at ? `<br><span class="adm-muted adm-small">${tr('Ya avisado el', 'Notified on')} ${day(lead.notified_at)}</span>` : ''}</td>
            <td data-label="${tr('Datos', 'Details')}">${language(lead.language)}${lead.marketing_opt_in ? `<br><span class="adm-muted adm-small">${tr('Acepta novedades', 'Opted in to news')}</span>` : ''}${lead.user_id ? `<br><a class="adm-small" href="#/personas/${esc(lead.user_id)}">${tr('Tiene cuenta', 'Has an account')}</a>` : ''}</td>
            <td data-label="${tr('Lo pidió', 'Requested')}"><span class="nowrap">${day(lead.created_at)}</span> <span class="adm-muted adm-small nowrap">${clock(lead.created_at)}</span></td>
            <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions">${canMail ? `<button class="adm-btn ghost sm" type="button" data-write aria-label="${tr('Escribir a', 'Write to')} ${esc(lead.name)}">${tr('Escribir', 'Write')}</button>` : ''}${notifyButton(lead)}${rowMenu(`interesado-${lead.id}`, lead.name, `<button class="adm-btn danger sm" type="button" data-delete aria-label="${tr('Borrar a', 'Delete the data of')} ${esc(lead.name)}">${tr('Borrar sus datos', 'Delete their data')}</button>`)}</div></td></tr>`;
    };
    return `${head(tr('Interesados', 'Waitlist'), tr('Pidieron que les avisemos cuando un curso esté disponible; no necesitan cuenta. El sitio todavía no envía ese correo solo: envíalo desde aquí, a una persona o a todos los pendientes de un curso.', 'People who asked us to notify them when a course is available; they don’t need an account. The site doesn’t send that email on its own yet: send it from here, to one person or to everyone waiting for a course.'),
        `${csvLink(exportUrl, tr('interesados', 'waitlist'), exportLabel(filters, list.length))}<button class="adm-btn" type="button" id="leads-excel" ${list.length ? '' : 'disabled'}>${tr('Descargar Excel', 'Download Excel')}</button>`)}
        ${peopleTabs('')}
        ${leads.length ? `${filterBar({ label: tr('Buscar interesados', 'Search the waitlist'), hint: tr('Nombre, correo o teléfono', 'Name, email or phone'), q: filters.q, live: true, hidden: { estado: filters.estado },
        chips: STATE_CHIPS.map(([key, text]) => ({ href: listUrl('interesados', { ...filters, estado: key }), text, count: count({ estado: key }), on: filters.estado === key })),
        selects: `${courses.length > 1 || filters.curso ? filterSelect('curso', tr('Curso', 'Course'), [['', tr('Todos', 'All')], ...courses.map(([id, title]) => [id, `${title} (${count({ curso: id })})`])], filters.curso) : ''}${filterSelect('idioma', tr('Idioma', 'Language'), [['', tr('Todos', 'All')], ...['es', 'en'].map((code) => [code, language(code)])], filters.idioma)}${filterCheck('novedades', tr('Acepta novedades', 'Opted in to news'), filters.novedades)}` })}
        <div id="leads-count">${filterSummary({ section: 'interesados', filters, total: list.length, one: tr('interesado', 'person on the waitlist'), many: tr('interesados', 'people on the waitlist'), live: true, note: total > leads.length ? tr(`Se muestran los ${leads.length} más recientes de ${total}. La descarga en CSV los trae todos.`, `Showing the ${leads.length} most recent of ${total}. The CSV download includes them all.`) : '',
        labels: { curso: (value) => courses.find(([id]) => id === value)?.[1] ?? value, idioma: (value) => language(value), novedades: tr('Acepta novedades', 'Opted in to news') } })}</div>
        ${leadsBulk({ picked: picked.size, shown: list.length, pending: pendingEmails(list).length, copied, canNotify: canMail })}${paymentsOpen ? '' : `<p class="adm-note">${tr('Los pagos están apagados: por ahora nadie puede comprar. Quien se anota en un curso a la venta espera a que los enciendas.', 'Payments are off: nobody can buy for now. People who sign up for a course on sale are waiting for you to turn them on.')}</p>`}` : ''}
        <div class="adm-table-wrap" id="leads-list"><table class="adm-table stack"><thead><tr><th class="is-check"><span class="sr-only">${tr('Marcar', 'Select')}</span></th><th>${tr('Persona', 'Person')}</th><th>${tr('Curso', 'Course')}</th><th>${tr('Estado', 'Status')}</th><th>${tr('Datos', 'Details')}</th><th>${tr('Lo pidió', 'Requested')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters(filters) ? noMatches(7, '#/interesados') : empty(tr('Todavía no hay interesados. Aparecen cuando alguien toca «Avísame» en un curso Próximamente.', 'There is nobody on the waitlist yet. People show up here when they tap “Notify me” on a “Coming soon” course.'), 7, { name: 'interesados' })}
        </tbody></table></div>`;
}

const [yes, no] = tr(['Sí', 'No'], ['Yes', 'No']);
// Hoja de Excel con la lista (todo como texto: nada se vuelve fórmula).
export const leadsSheets = (leads, generatedAt = new Date().toISOString()) => [{
    name: tr('Interesados', 'Waitlist'),
    note: `Solara Field School · ${tr('Interesados («Avísame») · generado', 'Waitlist (“Notify me”) · generated')} ${generatedAt.slice(0, 16).replace('T', ' ')} UTC`,
    columns: [
        { title: tr('Fecha', 'Date'), width: 18, type: 'date' }, { title: tr('Nombre', 'Name'), width: 26 }, { title: tr('Correo', 'Email address'), width: 32 }, { title: tr('Teléfono', 'Phone'), width: 18 },
        { title: tr('Curso', 'Course'), width: 32 }, { title: tr('Idioma', 'Language'), width: 10 }, { title: tr('Tiene cuenta', 'Has an account'), width: tr(13, 15) }, { title: tr('Ya tiene el curso', 'Already has the course'), width: tr(18, 23) },
        { title: tr('Acepta novedades', 'Opted in to news'), width: tr(16, 17) }, { title: tr('Avisado el', 'Notified on'), width: 18, type: 'date' }, { title: tr('Antes escribió como', 'Previously signed up as'), width: 32 }
    ],
    rows: leads.map((lead) => [lead.created_at, lead.name, lead.email, lead.phone, named(lead, 'course_title'), language(lead.language), lead.user_id ? yes : no, lead.enrolled ? yes : no, lead.marketing_opt_in ? yes : no, lead.notified_at ?? null, lead.previous_contact ?? ''])
}];

export const leadsFileName = (today = schoolToday()) => `solara-${tr('interesados', 'waitlist')}-${today}.xlsx`;
