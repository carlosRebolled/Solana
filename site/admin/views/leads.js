// Vistas de interesados: personas que tocaron «Avísame» en un curso Próximamente, y su Excel.
import { esc, when } from '../core/format.js';
import { head, empty } from '../core/html.js';

const language = (code) => (code === 'en' ? 'Inglés' : 'Español');

// `course`: identificador del curso para filtrar ('' = todos).
export function leadsPage({ leads, course = '', exportUrl }) {
    const courses = [...new Map(leads.map((lead) => [lead.course_id, lead.course_title])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const list = leads.filter((lead) => !course || lead.course_id === course);
    const count = (id) => leads.filter((lead) => lead.course_id === id).length;
    return `${head('Interesados', 'Personas que pidieron que les avisemos cuando un curso esté disponible. No necesitan cuenta. Descarga la lista para llevarla a tu CRM.',
        `<a class="adm-btn ghost" href="${esc(exportUrl)}" download>Descargar CSV</a><button class="adm-btn" type="button" id="leads-excel" ${leads.length ? '' : 'disabled'}>Descargar Excel</button>`)}
        ${courses.length > 1 ? `<div class="adm-toolbar" role="group" aria-label="Filtrar por curso"><a class="adm-btn ${course ? 'ghost' : ''} sm" href="#/interesados" ${course ? '' : 'aria-current="true"'}>Todos (${leads.length})</a>${courses.map(([id, title]) => `<a class="adm-btn ${course === id ? '' : 'ghost'} sm" href="#/interesados?curso=${encodeURIComponent(id)}" ${course === id ? 'aria-current="true"' : ''}>${esc(title)} (${count(id)})</a>`).join('')}</div>` : ''}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>Fecha</th><th>Nombre</th><th>Correo</th><th>Teléfono</th><th>Curso</th><th>Estado</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${list.length ? list.map((lead) => `<tr data-lead="${esc(lead.id)}">
            <td data-label="Fecha">${when(lead.created_at)}</td>
            <td data-label="Nombre"><strong>${esc(lead.name)}</strong><br><span class="adm-muted adm-small">${language(lead.language)}${lead.user_id ? ' · tiene cuenta' : ''}</span></td>
            <td data-label="Correo"><a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a></td>
            <td data-label="Teléfono">${lead.phone ? esc(lead.phone) : '<span class="adm-muted">—</span>'}</td>
            <td data-label="Curso">${esc(lead.course_title)}</td>
            <td data-label="Estado">${lead.enrolled ? '<span class="adm-badge ok">Ya compró</span>' : '<span class="adm-badge info">Interesado</span>'}</td>
            <td data-label="Acciones"><button class="adm-btn danger sm" type="button" data-delete aria-label="Borrar a ${esc(lead.name)}">Borrar</button></td>
        </tr>`).join('') : empty('Todavía no hay interesados. Aparecen cuando alguien toca «Avísame» en un curso Próximamente.', 7)}
        </tbody></table></div>`;
}

// Hoja de Excel con la lista (todo como texto: nada se vuelve fórmula).
export const leadsSheets = (leads, generatedAt = new Date().toISOString()) => [{
    name: 'Interesados',
    note: `Solara Field School · Interesados («Avísame») · generado ${generatedAt.slice(0, 16).replace('T', ' ')} UTC`,
    columns: [
        { title: 'Fecha', width: 18, type: 'date' }, { title: 'Nombre', width: 26 }, { title: 'Correo', width: 32 }, { title: 'Teléfono', width: 18 },
        { title: 'Curso', width: 32 }, { title: 'Idioma', width: 10 }, { title: 'Tiene cuenta', width: 13 }, { title: 'Ya compró el curso', width: 18 }
    ],
    rows: leads.map((lead) => [lead.created_at, lead.name, lead.email, lead.phone, lead.course_title, language(lead.language), lead.user_id ? 'Sí' : 'No', lead.enrolled ? 'Sí' : 'No'])
}];

export const leadsFileName = (today = new Date().toISOString().slice(0, 10)) => `solara-interesados-${today}.xlsx`;
