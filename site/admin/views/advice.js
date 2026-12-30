// Vistas de la asesoría de una organización: las consultas, el tiempo del mes y el formulario para responder.
import { esc, when, dateText, fileSize, pill, plural } from '../core/format.js';
import { field, select, formFoot } from '../core/html.js';
import { meter } from '../core/charts.js';
import { tr } from '../core/language.js';

const STATES = { waiting: ['warn', () => tr('Por responder', 'To answer')], answered: ['', () => tr('Respondida', 'Answered')], proposed: ['', () => tr('Espera confirmación', 'Awaiting go-ahead')], accepted: ['ok', () => tr('Trabajo en marcha', 'Work in progress')], done: ['', () => tr('Cerrada', 'Closed')] };
export const caseState = ({ state, waiting }) => (waiting && state !== 'done' ? 'waiting' : state === 'question' ? 'answered' : state);
const CATEGORIES = { platform: () => tr('La plataforma', 'The platform'), courses: () => tr('Los cursos', 'The courses'), program: () => tr('Su programa de formación', 'Their training program'), other: () => tr('Otra cosa', 'Something else') };
const lines = (text) => esc(text).replace(/\n/g, '<br>');

/** El tiempo de consultas del mes. Avisa desde el 80 %, para ofrecer un trabajo a la medida o el plan siguiente. */
export function supportTime({ minutes, limit }) {
    const over = limit && minutes >= limit;
    const near = limit && !over && minutes >= limit * 0.8;
    return `<div id="advice-time"><p><strong>${tr('Consultas este mes', 'Questions this month')}:</strong> ${limit ? tr(`${minutes} de ${limit} minutos`, `${minutes} of ${limit} minutes`) : `${plural(minutes, tr('minuto', 'minute'), tr('minutos', 'minutes'))} · ${tr('sin tiempo definido', 'no time set')}`}
        <button class="adm-btn ghost sm" type="button" data-support>${tr('Cambiar tiempo', 'Change time')}</button></p>${limit ? meter({ value: Math.min(minutes, limit), max: limit, label: `${Math.round((minutes * 100) / limit)} %` }) : ''}
        ${over ? `<p>${pill(tr('Pasó su tiempo: responde en 3 días hábiles hasta el mes siguiente', 'Over its time: reply within 3 business days until next month'), 'warn')}</p>` : near ? `<p>${pill(tr('Ya usó más del 80 % de su tiempo', 'More than 80% of its time is used'), 'warn')}</p>` : ''}</div>`;
}

export function organizationAdvice(organization, { cases, minutes, limit, projects }) {
    const open = cases.filter((row) => row.state !== 'done');
    const thread = (row) => { const state = caseState(row); return `<details class="adm-case"${state === 'waiting' ? ' open' : ''}><summary><strong>${esc(row.title)}</strong> <span class="adm-muted adm-small">${(CATEGORIES[row.category] ?? CATEGORIES.other)()}</span> ${pill(STATES[state][1](), STATES[state][0])}${row.waiting ? ` <span class="adm-muted adm-small">${row.dueOn ? `${tr('Responde a más tardar el', 'Reply by')} ${dateText(row.dueOn)}` : tr('En espera de su turno', 'Waiting its turn')}</span>` : ''}</summary>
        <ul class="adm-list">${row.messages.map((entry) => `<li><span><strong>${entry.solara ? 'Solara' : esc(entry.name ?? '')}</strong>${entry.solara && entry.name ? ` <span class="adm-muted adm-small">${esc(entry.name)}</span>` : ''}<br>${entry.file ? `<a href="/api/case-files/${encodeURIComponent(entry.file.id)}" download="${esc(entry.file.name)}">${esc(entry.file.name)}</a> <span class="adm-muted adm-small">${fileSize(entry.file.size)}</span>` : lines(entry.body)}</span><span class="adm-muted adm-small">${when(entry.at)}${entry.minutes ? `<br>${entry.minutes} min` : ''}</span></li>`).join('')}</ul></details>`; };
    const first = open.find((row) => row.waiting && row.dueOn) ?? open[0];
    return `<form novalidate><h2>${tr('Asesoría', 'Advice')} · ${esc(organization.name)}</h2>
    ${supportTime({ minutes, limit })}
    <p class="adm-muted">${tr('Trabajos a la medida este trimestre', 'Custom work this quarter')}: ${projects.used}${projects.limit ? ` / ${projects.limit}` : ''}</p>
    <div id="advice-cases">${cases.length ? cases.map(thread).join('') : `<p class="adm-muted">${tr('Todavía no hay consultas. Quien dirige las escribe desde su campus, en «Asesoría».', 'There are no questions yet. Directors write them from their campus, in “Advice”.')}</p>`}</div>
    ${open.length ? `<h3>${tr('Responder', 'Reply')}</h3><div class="adm-form">
        ${select('case', tr('Consulta', 'Question'), open.map((row) => [row.id, row.title]), first.id)}
        ${field('minutes', tr('Minutos que tomó', 'Minutes it took'), '', { type: 'number', required: true, attrs: 'min="0" max="600" step="1" inputmode="numeric"', help: tr('Quien dirige no los ve.', 'The director doesn’t see them.') })}
        ${field('body', tr('Respuesta', 'Reply'), '', { type: 'textarea', wide: true, required: true, attrs: 'maxlength="3000" rows="5"' })}
        ${select('action', tr('Al enviar', 'When sent'), [['answer', tr('Queda respondida', 'Mark as answered')], ['propose', tr('Proponer como trabajo a la medida', 'Suggest it as custom work')], ['done', tr('Responder y cerrar', 'Reply and close')]], 'answer')}</div>
    ${formFoot(tr('Enviar respuesta', 'Send reply'))}` : `<div class="adm-form-foot"><button class="adm-btn" type="button" data-close>${tr('Listo', 'Done')}</button></div>`}</form>`;
}

export const supportForm = (limit) => `<form novalidate><h2>${tr('Tiempo de consultas al mes', 'Question time per month')}</h2><div class="adm-form">
    ${field('minutes', tr('Minutos al mes', 'Minutes per month'), limit ?? '', { type: 'number', wide: true, attrs: 'min="1" max="6000" step="1" inputmode="numeric" autofocus', help: tr('Al pasarlo, el plazo de respuesta sube de 1 a 3 días hábiles hasta el mes siguiente. Vacío: siempre 1 día.', 'Once it’s used up, the reply time goes from 1 to 3 business days until next month. Empty: always 1 day.') })}</div>${formFoot()}</form>`;
