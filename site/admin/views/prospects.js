// Organizaciones → Interesadas: instituciones que preguntaron, en qué etapa van y qué sigue con cada una.
import { dateText, day, esc, pill, plural } from '../core/format.js';
import { downloadMenu, empty, field, formFoot, head, noMatches, rowMenu, select } from '../core/html.js';
import { filterBar, filterSelect, hasFilters, listUrl } from '../core/filters.js';
import { tr } from '../core/language.js';
import { STAGES, isOpen, needsStep } from '../../js/prospect-rules.js';
import { schoolToday } from '../../js/course-sale.js';

export const PROSPECT_FILTERS = ['ver', 'etapa', 'q'];
export const organizationTabs = (current) => `<nav class="adm-tabs" aria-label="${tr('Partes de organizaciones', 'Parts of organizations')}">${[['', tr('Con espacio', 'With a space')], ['interesadas', tr('Interesadas', 'Interested')]]
    .map(([ver, text]) => `<a href="${listUrl('organizaciones', { ver })}"${ver === current ? ' aria-current="page"' : ''}>${text}</a>`).join('')}</nav>`;

const stageName = (key) => { const found = STAGES.find(([id]) => id === key); return found ? tr(found[1], found[2]) : key; };
const TONE = { won: 'ok', lost: '', new: 'warn' };

export function prospectsView({ prospects, waiting, filters = {}, exportUrl = '', today = schoolToday() }) {
    const { etapa = '', q = '' } = filters;
    const list = prospects.filter((row) => !etapa || row.stage === etapa);
    const late = prospects.filter((row) => needsStep(row, today)).length;
    const next = (row) => (row.next_step ? `${esc(row.next_step)}<br><span class="adm-small${isOpen(row) && row.next_on < today ? '' : ' adm-muted'}">${dateText(row.next_on)}</span>${isOpen(row) && row.next_on < today ? ` ${pill(tr('Atrasado', 'Overdue'), 'warn')}` : ''}` : isOpen(row) ? pill(tr('Falta el próximo paso', 'Next step missing'), 'warn') : '—');
    const row = (item) => `<tr data-prospect="${esc(item.id)}" data-search="${esc([item.name, item.contact, item.email, item.owner_name, item.note].join(' '))}">
        <td class="is-main" data-label="${tr('Institución', 'Institution')}"><strong>${esc(item.name)}</strong>${item.people ? ` <span class="adm-muted adm-small">${plural(item.people, tr('persona', 'person'), tr('personas', 'people'))}</span>` : ''}<br><span class="adm-muted adm-small">${esc([item.contact, item.email].filter(Boolean).join(' · '))}</span></td>
        <td class="is-state" data-label="${tr('Etapa', 'Stage')}">${pill(stageName(item.stage), TONE[item.stage] ?? '')}</td><td data-label="${tr('Responsable', 'Owner')}">${item.owner_name ? esc(item.owner_name) : `<span class="adm-muted">${tr('Sin responsable', 'No owner')}</span>`}</td>
        <td data-label="${tr('Próximo paso', 'Next step')}">${next(item)}</td>
        <td class="is-actions" data-label="${tr('Acciones', 'Actions')}"><div class="adm-actions"><button class="adm-btn ghost sm" type="button" data-edit-prospect>${tr('Editar', 'Edit')}<span class="sr-only">: ${esc(item.name)}</span></button>${rowMenu(`interesada-${item.id}`, item.name, `<button class="adm-btn ghost sm danger" type="button" data-remove-prospect>${tr('Quitar del seguimiento', 'Stop following up')}</button>`)}</div></td></tr>`;
    return `${head(tr('Organizaciones', 'Organizations'), tr('Las instituciones que preguntaron por Solara. Cada una con su etapa, quién la atiende y qué sigue.', 'Institutions that asked about Solara. Each one with its stage, who is looking after it and what comes next.'),
        `<button class="adm-btn" type="button" data-new-prospect>${tr('Nueva institución', 'New institution')}</button>${prospects.length ? downloadMenu([{ kind: 'prospects', name: tr('Interesadas', 'Interested'), file: tr('instituciones-interesadas', 'interested-institutions'), url: exportUrl }]) : ''}`)}
        ${organizationTabs('interesadas')}
        ${waiting.length ? `<section class="adm-card" id="waiting-messages"><h2>${tr('Mensajes sin seguimiento', 'Messages with no follow-up')} (${waiting.length})</h2><ul class="adm-list">${waiting.map((item) => `<li data-waiting="${esc(item.id)}"><span><strong>${esc(item.name || item.email || tr('Sin nombre', 'No name'))}</strong> <span class="adm-muted adm-small">${day(item.created_at)}</span><br><span class="adm-small">${esc(item.message.replace(/\s+/g, ' ').slice(0, 160))}</span></span><button class="adm-btn ghost sm" type="button" data-follow-message>${tr('Dar seguimiento', 'Follow up')}</button></li>`).join('')}</ul></section>` : ''}
        ${late ? `<p class="adm-note">${tr(`${plural(late, 'institución', 'instituciones')} sin próximo paso o con la fecha pasada.`, `${plural(late, 'institution', 'institutions')} with no next step or a past date.`)}</p>` : ''}
        ${prospects.length ? filterBar({ label: tr('Buscar institución', 'Search institutions'), hint: tr('Nombre, contacto o responsable', 'Name, contact or owner'), q, live: true, hidden: { ver: 'interesadas' }, chips: [],
        selects: filterSelect('etapa', tr('Etapa', 'Stage'), [['', tr('Todas', 'All')], ...STAGES.map(([key]) => [key, `${stageName(key)} (${prospects.filter((item) => item.stage === key).length})`])], etapa) }) : ''}
        <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Institución', 'Institution')}</th><th>${tr('Etapa', 'Stage')}</th><th>${tr('Responsable', 'Owner')}</th><th>${tr('Próximo paso', 'Next step')}</th><th><span class="sr-only">${tr('Acciones', 'Actions')}</span></th></tr></thead><tbody>
        ${list.length ? list.map(row).join('') : hasFilters({ etapa, q }) ? noMatches(5, listUrl('organizaciones', { ver: 'interesadas' })) : empty(tr('Todavía no hay instituciones en seguimiento.', 'There are no institutions being followed up yet.'), 5, { name: 'organizaciones' })}</tbody></table></div>`;
}

export const prospectForm = (row, team) => `<form novalidate><h2>${row?.id ? tr('Editar institución', 'Edit institution') : tr('Nueva institución', 'New institution')}</h2><div class="adm-form">
    ${field('name', tr('Institución', 'Institution'), row?.name, { required: true, wide: true, attrs: 'maxlength="160" autofocus' })}
    ${field('contact', tr('Contacto', 'Contact'), row?.contact, { attrs: 'maxlength="160"' })}${field('email', tr('Correo', 'Email address'), row?.email, { type: 'email' })}
    ${field('people', tr('Personas', 'People'), row?.people ?? '', { type: 'number', attrs: 'min="1" inputmode="numeric"' })}${select('stage', tr('Etapa', 'Stage'), STAGES.map(([key]) => [key, stageName(key)]), row?.stage ?? 'new')}
    ${select('owner_id', tr('Responsable', 'Owner'), [['', tr('Sin responsable', 'No owner')], ...team.map((person) => [person.id, person.name])], row?.owner_id ?? '', { wide: true })}
    ${field('next_step', tr('Próximo paso', 'Next step'), row?.next_step, { attrs: 'maxlength="200"' })}${field('next_on', tr('Fecha del próximo paso', 'Next step date'), row?.next_on ?? '', { type: 'date' })}
    ${field('note', tr('Notas', 'Notes'), row?.note, { type: 'textarea', wide: true, attrs: 'maxlength="2000" rows="4"' })}</div>${formFoot()}</form>`;
