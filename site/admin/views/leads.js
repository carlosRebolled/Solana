// Vistas de interesados: personas que tocaron «Avísame» en un curso Próximamente, y su Excel.
import { esc, day, when, plural } from '../core/format.js';
import { head, empty, csvLink, listSearch } from '../core/html.js';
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

// `course`: identificador del curso para filtrar ('' = todos).
export function leadsPage({ leads, course = '', exportUrl, canMail = false }) {
    const courses = [...new Map(leads.map((lead) => [lead.course_id, lead.course_title])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const list = leads.filter((lead) => !course || lead.course_id === course);
    const pending = pendingEmails(leads, course).length;
    const count = (id) => leads.filter((lead) => lead.course_id === id).length;
    return `${head('Interesados', 'Personas que pidieron que les avisemos cuando un curso esté disponible. No necesitan cuenta. El sitio todavía no envía ese correo solo: cuando el curso se pueda comprar, escríbeles con «Escribir» y marca a quién ya le avisaste. Descarga la lista para llevarla a tu CRM.',
        `${csvLink(exportUrl, 'interesados', 'Descargar CSV')}<button class="adm-btn" type="button" id="leads-excel" ${leads.length ? '' : 'disabled'}>Descargar Excel</button>`)}
        ${courses.length > 1 ? `<div class="adm-toolbar" role="group" aria-label="Filtrar por curso"><a class="adm-btn ${course ? 'ghost' : ''} sm" href="#/interesados" ${course ? '' : 'aria-current="true"'}>Todos (${leads.length})</a>${courses.map(([id, title]) => `<a class="adm-btn ${course === id ? '' : 'ghost'} sm" href="#/interesados?curso=${encodeURIComponent(id)}" ${course === id ? 'aria-current="true"' : ''}>${esc(title)} (${count(id)})</a>`).join('')}</div>` : ''}
        <div class="adm-toolbar" id="leads-pending">${pending ? `<button class="adm-btn ghost" type="button" data-copy-emails>Copiar ${plural(pending, 'correo', 'correos')} por avisar</button><p class="adm-muted adm-small">Pégalos en «CCO» para que nadie vea los correos de las demás personas.</p>` : ''}</div>
        ${listSearch('Buscar interesado', list.length)}<div class="adm-table-wrap" id="leads-list"><table class="adm-table stack"><thead><tr><th>Fecha</th><th>Nombre</th><th>Correo</th><th>Teléfono</th><th>Curso</th><th>Estado</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${list.length ? list.map((lead) => `<tr data-lead="${esc(lead.id)}">
            <td data-label="Fecha">${when(lead.created_at)}</td>
            <td data-label="Nombre"><strong>${esc(lead.name)}</strong><br><span class="adm-muted adm-small">${language(lead.language)}${lead.user_id ? ' · tiene cuenta' : ''}${lead.marketing_opt_in ? ' · acepta novedades' : ''}${lead.previous_contact ? `<br>Antes escribió como: ${esc(lead.previous_contact)}` : ''}</span></td>
            <td data-label="Correo"><a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a></td>
            <td data-label="Teléfono">${lead.phone ? esc(lead.phone) : '<span class="adm-muted">—</span>'}</td>
            <td data-label="Curso">${esc(lead.course_title)}</td>
            <td data-label="Estado">${lead.enrolled ? '<span class="adm-badge ok">Ya compró</span>' : '<span class="adm-badge info">Interesado</span>'}${lead.notified_at ? `<br><span class="adm-muted adm-small">Ya avisado el ${day(lead.notified_at)}</span>` : ''}</td>
            <td data-label="Acciones"><div class="adm-actions">${canMail ? `<button class="adm-btn ghost sm" type="button" data-write aria-label="Escribir a ${esc(lead.name)}">Escribir</button>` : ''}${notifyButton(lead)}<button class="adm-btn danger sm" type="button" data-delete aria-label="Borrar a ${esc(lead.name)}">Borrar</button></div></td>
        </tr>`).join('') : empty('Todavía no hay interesados. Aparecen cuando alguien toca «Avísame» en un curso Próximamente.', 7)}
        </tbody></table></div>`;
}

// Hoja de Excel con la lista (todo como texto: nada se vuelve fórmula).
export const leadsSheets = (leads, generatedAt = new Date().toISOString()) => [{
    name: 'Interesados',
    note: `Solara Field School · Interesados («Avísame») · generado ${generatedAt.slice(0, 16).replace('T', ' ')} UTC`,
    columns: [
        { title: 'Fecha', width: 18, type: 'date' }, { title: 'Nombre', width: 26 }, { title: 'Correo', width: 32 }, { title: 'Teléfono', width: 18 },
        { title: 'Curso', width: 32 }, { title: 'Idioma', width: 10 }, { title: 'Tiene cuenta', width: 13 }, { title: 'Ya compró el curso', width: 18 },
        { title: 'Acepta novedades', width: 16 }, { title: 'Avisado el', width: 18, type: 'date' }, { title: 'Antes escribió como', width: 32 }
    ],
    rows: leads.map((lead) => [lead.created_at, lead.name, lead.email, lead.phone, lead.course_title, language(lead.language), lead.user_id ? 'Sí' : 'No', lead.enrolled ? 'Sí' : 'No', lead.marketing_opt_in ? 'Sí' : 'No', lead.notified_at ?? null, lead.previous_contact ?? ''])
}];

export const leadsFileName = (today = schoolToday()) => `solara-interesados-${today}.xlsx`;
