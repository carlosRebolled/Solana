// Vistas de interesados: personas que tocaron «Avísame» en un curso Próximamente, y su Excel.
import { esc, clock, day, emailText, pill, plural } from '../core/format.js';
import { head, empty, noMatches, csvLink, person, rowMenu } from '../core/html.js';
import { exportLabel, filterBar, filterCheck, filterSelect, filterSummary, hasFilters, listUrl } from '../core/filters.js';
import { schoolToday } from '../../js/course-sale.js';

const language = (code) => (code === 'en' ? 'Inglés' : 'Español');

// `notified_at`: cuándo se le escribió para decirle que el curso ya está disponible (null = falta).
const notifyButton = (lead) => (lead.notified_at === undefined ? ''
    : `<button class="adm-btn ghost sm" type="button" data-notify aria-label="${lead.notified_at ? 'Quitar marca de avisado a' : 'Marcar avisado a'} ${esc(lead.name)}">${lead.notified_at ? 'Quitar marca' : 'Marcar avisado'}</button>`);

// Texto con que se abre la ventana para escribirle. Solo dice que el curso ya se puede comprar si es cierto (`onSale`).
export function leadMail(lead, { onSale, link = '' }) {
    const first = lead.name.trim().split(/\s+/)[0];
    if (lead.language === 'en') return { subject: `About «${lead.course_title}»`, body: `Hi ${first},\n\n${onSale ? `You asked us to let you know when «${lead.course_title}» was available. You can get it now.${link ? `\n\n${link}` : ''}` : ''}` };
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
const STATE_CHIPS = [['', 'Todos'], ['por-avisar', 'Por avisar'], ['avisados', 'Avisados'], ['compraron', 'Ya tienen el curso']];
const STATE_PILL = { compraron: ['Ya tiene el curso', 'ok'], avisados: ['Avisado', 'info'], 'por-avisar': ['Por avisar', 'warn'] };

// Acciones sobre las filas marcadas. `copied`: cuántos correos se acaban de copiar (ofrece marcarlos de una vez).
export function leadsBulk({ picked = 0, shown = 0, pending = 0, copied = 0 }) {
    if (!shown) return '<div id="leads-bulk"></div>';
    const marked = picked ? `<p><strong>${plural(picked, 'persona marcada', 'personas marcadas')}</strong></p><button class="adm-btn sm" type="button" data-bulk="true">Marcar como avisadas</button><button class="adm-btn ghost sm" type="button" data-bulk="false">Quitar la marca de avisadas</button><button class="adm-btn ghost sm" type="button" data-pick="none">No marcar ninguna</button>` : '';
    const copy = pending ? `<button class="adm-btn ghost sm" type="button" data-copy-emails>Copiar ${plural(pending, 'correo', 'correos')} por avisar</button>` : '';
    const after = copied ? `<p>Pégalos en «CCO» para que nadie vea los correos de las demás personas.</p><button class="adm-btn sm" type="button" data-bulk-copied>Ya les escribí: marcar ${copied === 1 ? 'a esta persona como avisada' : `a estas ${copied} como avisadas`}</button>` : '';
    return `<div id="leads-bulk" class="adm-bulk${picked ? ' is-on' : ''}" role="group" aria-label="Acciones para varias personas">${marked || `<button class="adm-btn ghost sm" type="button" data-pick="all">Marcar ${shown === 1 ? 'la que se ve' : `las ${shown} que se ven`}</button>${copy}${after}`}</div>`;
}

// `course`: identificador del curso para filtrar ('' = todos). `picked`: identificadores de las filas marcadas. `total`: cuántos
// hay en la base (la lista trae hasta 5 000).
export function leadsPage({ leads, course = '', filters: given = {}, exportUrl, canMail = false, picked = new Set(), copied = 0, total = leads.length }) {
    const filters = { estado: '', curso: course, idioma: '', novedades: '', q: '', ...given };
    const courses = [...new Map(leads.map((lead) => [lead.course_id, lead.course_title]))].sort((a, b) => a[1].localeCompare(b[1], 'es'));
    const list = leadsShown(leads, filters);
    // Cada cuenta va con los demás filtros puestos: al tocar la ficha se ven justo esas personas.
    const count = (change) => leadsShown(leads, { ...filters, ...change }).length;
    const row = (lead) => {
        const [text, tone] = STATE_PILL[stateOf(lead)];
        return `<tr data-lead="${esc(lead.id)}" data-search="${esc([lead.name, lead.email, lead.phone, lead.course_title].join(' '))}"><td class="is-check"><input type="checkbox" data-pick-one aria-label="Marcar a ${esc(lead.name)}, ${esc(lead.course_title)}"${picked.has(String(lead.id)) ? ' checked' : ''}></td>
            <td class="is-main" data-label="Persona">${person({ name: lead.name, note: `<a href="mailto:${esc(lead.email)}">${emailText(lead.email)}</a>${lead.phone ? `<br><span class="sr-only">Teléfono: </span><span class="nowrap">${esc(lead.phone)}</span>` : ''}${lead.previous_contact ? `<br>Antes escribió como: ${esc(lead.previous_contact)}` : ''}` })}</td>
            <td data-label="Curso">${esc(lead.course_title)}</td>
            <td class="is-state" data-label="Estado">${pill(text, tone)}${lead.notified_at ? `<br><span class="adm-muted adm-small">Ya avisado el ${day(lead.notified_at)}</span>` : ''}</td>
            <td data-label="Datos">${language(lead.language)}${lead.marketing_opt_in ? '<br><span class="adm-muted adm-small">Acepta novedades</span>' : ''}${lead.user_id ? `<br><a class="adm-small" href="#/personas/${esc(lead.user_id)}">Tiene cuenta</a>` : ''}</td>
            <td data-label="Lo pidió"><span class="nowrap">${day(lead.created_at)}</span> <span class="adm-muted adm-small nowrap">${clock(lead.created_at)}</span></td>
            <td class="is-actions" data-label="Acciones"><div class="adm-actions">${canMail ? `<button class="adm-btn ghost sm" type="button" data-write aria-label="Escribir a ${esc(lead.name)}">Escribir</button>` : ''}${notifyButton(lead)}${rowMenu(`interesado-${lead.id}`, lead.name, `<button class="adm-btn danger sm" type="button" data-delete aria-label="Borrar a ${esc(lead.name)}">Borrar sus datos</button>`)}</div></td></tr>`;
    };
    return `${head('Interesados', 'Pidieron que les avisemos cuando un curso esté disponible; no necesitan cuenta. El sitio todavía no envía ese correo solo: escríbeles y marca a quién ya le avisaste.',
        `${csvLink(exportUrl, 'interesados', exportLabel(filters, list.length))}<button class="adm-btn" type="button" id="leads-excel" ${list.length ? '' : 'disabled'}>Descargar Excel</button>`)}
        ${leads.length ? `${filterBar({ label: 'Buscar interesados', hint: 'Nombre, correo o teléfono', q: filters.q, live: true, hidden: { estado: filters.estado },
        chips: STATE_CHIPS.map(([key, text]) => ({ href: listUrl('interesados', { ...filters, estado: key }), text, count: count({ estado: key }), on: filters.estado === key })),
        selects: `${courses.length > 1 || filters.curso ? filterSelect('curso', 'Curso', [['', 'Todos'], ...courses.map(([id, title]) => [id, `${title} (${count({ curso: id })})`])], filters.curso) : ''}${filterSelect('idioma', 'Idioma', [['', 'Todos'], ['es', 'Español'], ['en', 'Inglés']], filters.idioma)}${filterCheck('novedades', 'Acepta novedades', filters.novedades)}` })}
        <div id="leads-count">${filterSummary({ section: 'interesados', filters, total: list.length, one: 'interesado', many: 'interesados', live: true, note: total > leads.length ? `Se muestran los ${leads.length} más recientes de ${total}. La descarga en CSV los trae todos.` : '',
        labels: { curso: (value) => courses.find(([id]) => id === value)?.[1] ?? value, idioma: (value) => language(value), novedades: 'Acepta novedades' } })}</div>
        ${leadsBulk({ picked: picked.size, shown: list.length, pending: pendingEmails(list).length, copied })}` : ''}
        <div class="adm-table-wrap" id="leads-list"><table class="adm-table stack"><thead><tr><th class="is-check"><span class="sr-only">Marcar</span></th><th>Persona</th><th>Curso</th><th>Estado</th><th>Datos</th><th>Lo pidió</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters(filters) ? noMatches(7, '#/interesados') : empty('Todavía no hay interesados. Aparecen cuando alguien toca «Avísame» en un curso Próximamente.', 7, { name: 'interesados' })}
        </tbody></table></div>`;
}

// Hoja de Excel con la lista (todo como texto: nada se vuelve fórmula).
export const leadsSheets = (leads, generatedAt = new Date().toISOString()) => [{
    name: 'Interesados',
    note: `Solara Field School · Interesados («Avísame») · generado ${generatedAt.slice(0, 16).replace('T', ' ')} UTC`,
    columns: [
        { title: 'Fecha', width: 18, type: 'date' }, { title: 'Nombre', width: 26 }, { title: 'Correo', width: 32 }, { title: 'Teléfono', width: 18 },
        { title: 'Curso', width: 32 }, { title: 'Idioma', width: 10 }, { title: 'Tiene cuenta', width: 13 }, { title: 'Ya tiene el curso', width: 18 },
        { title: 'Acepta novedades', width: 16 }, { title: 'Avisado el', width: 18, type: 'date' }, { title: 'Antes escribió como', width: 32 }
    ],
    rows: leads.map((lead) => [lead.created_at, lead.name, lead.email, lead.phone, lead.course_title, language(lead.language), lead.user_id ? 'Sí' : 'No', lead.enrolled ? 'Sí' : 'No', lead.marketing_opt_in ? 'Sí' : 'No', lead.notified_at ?? null, lead.previous_contact ?? ''])
}];

export const leadsFileName = (today = schoolToday()) => `solara-interesados-${today}.xlsx`;
