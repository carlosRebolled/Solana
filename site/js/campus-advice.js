// La asesoría de Solara (#advice), para quien dirige una organización: consultas con su plazo y trabajos a la medida por confirmar.
// Son funciones que devuelven HTML con el texto escapado; los datos y los clics los maneja campus-organization.js.
import { tr, esc } from './ui.js';
import { count, day } from './campus-kit.js';
import { box, more, none } from './campus-team-kit.js';
import { pill } from './campus-training.js';

const lines = (text) => esc(text).replace(/\n/g, '<br>');
const STATES = {
    waiting: ['going', () => tr('Espera respuesta de Solara', 'Waiting for Solara')], answered: ['done', () => tr('Respondida', 'Answered')],
    proposed: ['soon', () => tr('Espera tu confirmación', 'Waiting for your go-ahead')], accepted: ['going', () => tr('Trabajo en marcha', 'Work in progress')], done: ['quiet', () => tr('Cerrada', 'Closed')]
};
export const CATEGORIES = { platform: () => tr('La plataforma', 'The platform'), courses: () => tr('Los cursos', 'The courses'), program: () => tr('Nuestro programa de formación', 'Our training program'), other: () => tr('Otra cosa', 'Something else') };
const sizeText = (size) => (size < 1048576 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1048576).toFixed(1)} MB`);
const stateOf = ({ state, waiting }) => (state !== 'question' ? state : waiting ? 'waiting' : 'answered');
const daysText = (days) => count(days, 'día hábil', 'días hábiles', 'business day', 'business days');

function thread(row, replies, tools) {
    const state = stateOf(row);
    const [tone, name] = STATES[state];
    const deadline = row.waiting ? `<small>${row.dueOn ? `${tr('Respuesta a más tardar el', 'Reply by')} ${day(row.dueOn)}` : tr('En espera: la atendemos después de la anterior.', 'In line: we’ll get to it after the previous one.')}</small>` : '';
    const proposal = state === 'proposed' ? `<div class="advice-offer"><p>${tr('Solara lo propone como un trabajo a la medida. No empieza hasta que lo confirmes.', 'Solara suggests this as custom work. It doesn’t start until you confirm it.')}</p>
        <div class="profile-actions"><button class="btn btn-primary btn-small" type="button" data-case-do="accept">${tr('Confirmar el trabajo', 'Confirm the work')}</button><button class="btn btn-outline btn-small" type="button" data-case-do="decline">${tr('No por ahora', 'Not now')}</button></div></div>` : '';
    const reply = state === 'done' ? '' : `<form class="advice-reply notice-form" data-case-form novalidate><div class="profile-field"><label for="case-${esc(row.id)}">${tr('Escribir en esta consulta', 'Write in this question')}</label><textarea id="case-${esc(row.id)}" name="body" rows="3" maxlength="3000">${esc(replies.get(row.id) ?? '')}</textarea></div>
        <div class="profile-actions"><button class="btn btn-outline btn-small" type="submit">${tools.icon('mail')} ${tr('Enviar', 'Send')}</button><button class="btn btn-outline btn-small" type="button" data-case-file>${tools.icon('upload')} ${tr('Adjuntar documento', 'Attach a document')}</button><input type="file" data-case-upload accept=".pdf,.docx,.pptx,.xlsx,.jpg,.jpeg,.png" tabindex="-1" aria-label="${tr('Documento para esta consulta', 'Document for this question')}" hidden>${state === 'answered' || state === 'waiting' ? `<button class="campus-link-btn" type="button" data-case-do="close">${tr('Ya está resuelta', 'It’s solved')}</button>` : ''}<p class="profile-status" role="status"></p></div></form>`;
    return `<li data-case="${esc(row.id)}"><details${['proposed', 'answered'].includes(state) || replies.get(row.id) ? ' open' : ''}><summary><span class="advice-title"><strong>${esc(row.title)}</strong><small>${(CATEGORIES[row.category] ?? CATEGORIES.other)()}</small>${deadline}</span>${pill(tone, name())}</summary>
        <ol class="advice-thread">${row.messages.map((entry) => `<li${entry.solara ? ' data-solara' : ''}><small><strong>${entry.solara ? 'Solara' : esc(entry.name ?? tr('Quien dirigía antes', 'A former director'))}</strong> · ${day(entry.at)}</small>${entry.file ? `<p><a href="${entry.file.href ?? `/api/case-files/${encodeURIComponent(entry.file.id)}`}" download="${esc(entry.file.name)}">${esc(entry.file.name)}</a> <small>${sizeText(entry.file.size)}</small></p>` : `<p>${lines(entry.body)}</p>`}</li>`).join('')}</ol>${proposal}${reply}</details></li>`;
}

/** `ask`: la consulta a medio escribir. `replies`: lo que se está escribiendo en cada una. */
export function adviceView({ advice }, ask, replies, tools) {
    const { cases, days, backOn, projects } = advice;
    const open = cases.filter((row) => row.state !== 'done');
    const closed = cases.filter((row) => row.state === 'done');
    const list = (rows) => `<ul class="advice-list">${rows.map((row) => thread(row, replies, tools)).join('')}</ul>`;
    const mine = box('org-cases', tr('Tus consultas', 'Your questions'), (open.length ? list(open) : none(tr('No tienes consultas abiertas. Escribe la primera cuando la necesites.', 'You have no open questions. Write one whenever you need to.')))
        + (closed.length ? `<details class="notice-seen"><summary>${count(closed.length, 'consulta cerrada', 'consultas cerradas', 'closed question', 'closed questions')}</summary>${list(closed)}</details>` : ''));
    const form = box('org-case-title', tr('Pregúntale a Solara', 'Ask Solara'), `<form id="org-case" class="notice-form" novalidate>
        <div class="profile-field"><label for="case-category">${tr('¿De qué es tu consulta?', 'What kind of question is it?')}</label><select id="case-category" name="category"><option value="">${tr('Elige', 'Choose')}</option>${Object.entries(CATEGORIES).map(([id, name]) => `<option value="${id}"${id === ask.category ? ' selected' : ''}>${name()}</option>`).join('')}</select></div>
        <div class="profile-field"><label for="case-title">${tr('¿Sobre qué es?', 'What is it about?')}</label><input id="case-title" name="title" type="text" maxlength="120" value="${esc(ask.title)}" placeholder="${tr('Por ejemplo: qué curso conviene primero', 'For example: which course to start with')}"></div>
        <div class="profile-field"><label for="case-body">${tr('Tu consulta', 'Your question')}</label><textarea id="case-body" name="body" rows="5" maxlength="3000">${esc(ask.body)}</textarea></div>
        <div class="profile-actions"><button class="btn btn-primary" type="submit">${tr('Enviar consulta', 'Send question')}</button><p class="profile-status" id="org-case-status" role="status"></p></div></form>`,
    { hint: `${tr(`Respondemos en ${daysText(days)}, una consulta a la vez.`, `We reply within ${daysText(days)}, one question at a time.`)}${backOn ? ` ${tr(`Este mes hubo muchas; desde el ${day(backOn)} volvemos a 1 día hábil.`, `It has been a busy month; from ${day(backOn)} we’re back to 1 business day.`)}` : ''}` });
    const custom = box('org-custom', tr('Trabajos a la medida', 'Custom work'), `<p>${tr('Revisar un documento o un programa, armar una ruta para tu equipo o una reunión de asesoría. Cuéntalo en una consulta: te decimos si es un trabajo a la medida antes de empezar.', 'Reviewing a document or program, building a track for your team or an advice meeting. Tell us in a question: we’ll say if it’s custom work before we start.')}</p>
        ${projects.limit ? `<p class="advice-quota"><strong>${tr(`${projects.used} de ${projects.limit} este trimestre`, `${projects.used} of ${projects.limit} this quarter`)}</strong><small>${tr('Se renueva el', 'Renews on')} ${day(projects.renewsOn)}. ${tr('No se acumulan.', 'They don’t roll over.')}</small></p>` : ''}`);
    return `<div class="dir-split is-even"><div>${mine}</div><div>${form}${custom}</div></div>`;
}

/** En el resumen: solo si Solara respondió o propuso algo y le toca a quien dirige. */
export function adviceBox({ advice }) {
    const [next] = (advice?.cases ?? []).filter((row) => ['proposed', 'answered'].includes(stateOf(row)));
    if (!next) return '';
    return box('dir-advice', tr('Asesoría de Solara', 'Advice from Solara'), `<div class="notice-last"><strong>${esc(next.title)}</strong><small>${STATES[stateOf(next)][1]()}</small></div>`, { more: more('#advice', tr('Ver la respuesta', 'See the reply')) });
}
