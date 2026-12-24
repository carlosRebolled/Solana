// La ficha de observación de una pregunta de práctica. Solo dibuja: la usan el aula (campus-practice.js) y la vista previa del
// panel (admin/views/learning.js), así lo que ve el equipo es lo que verá quien estudia. Sus estilos, en css/campus-practica.css.
const svg = (path) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
export const MARKS = {
    right: svg('<path d="m5 12.5 4.5 4.5L19 7"/>'),
    wrong: svg('<path d="m7 7 10 10M17 7 7 17"/>'),
    review: svg('<path d="M6 21V4h11l-2.5 4L17 12H6"/>'),
    play: svg('<path d="M8 5.5v13l10-6.5Z" fill="currentColor"/>')
};
export const minute = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// `tools`: { tr, esc } de quien la dibuja. `card`:
//   number, total, kind, prompt, options   lo que se lee, ya en el idioma de la página
//   chosen                                 la opción que se tocó
//   reply                                  { right, correct, answer, why } después de contestar (right falta mientras se compara)
//   draft                                  lo que se lleva escrito en una abierta
//   margin, foot                           HTML propio de quien la usa
export function practiceCard({ number, total, example = false, kind, prompt, options = [], chosen = null, reply = null, draft = '', margin = '', foot = '' }, { tr, esc }) {
    const state = !reply ? 'ask' : reply.right === undefined ? 'compare' : reply.right ? 'right' : 'wrong';
    const option = (text, index) => {
        const mark = !reply ? '' : index === reply.correct ? 'right' : index === chosen ? 'wrong' : 'rest';
        const word = mark === 'right' ? tr('Correcta', 'Correct') : mark === 'wrong' ? tr('Tu respuesta', 'Your answer') : '';
        return `<li><button class="ficha-option" type="button" data-option="${index}" data-mark="${mark}" ${reply ? 'aria-disabled="true"' : ''}><span class="ficha-key" aria-hidden="true">${index + 1}</span><span class="ficha-text">${esc(text)}</span>${word ? `<span class="ficha-word">${MARKS[mark]}${word}</span>` : ''}</button></li>`;
    };
    const verdict = state === 'right' ? (kind === 'open' ? tr('La sabías', 'You knew it') : tr('Correcto', 'Correct')) : state === 'wrong' ? (kind === 'open' ? tr('Para repasar', 'To review') : tr('No es esa', 'Not quite')) : '';
    return `<article class="ficha" data-state="${state}">
        <header class="ficha-head"><span class="ficha-no"><span class="sr-only">${tr('Pregunta', 'Question')} </span>${number}<span aria-hidden="true"> / </span><span class="sr-only"> ${tr('de', 'of')} </span>${total}</span>
            <span class="ficha-kind">${kind === 'open' ? tr('Respuesta abierta', 'Open answer') : tr('Elige una', 'Choose one')}</span>${example ? `<span class="ficha-example">${tr('Ejemplo', 'Example')}</span>` : ''}</header>
        <div class="ficha-sheet">
            <h3 class="ficha-prompt" tabindex="-1">${esc(prompt)}</h3>
            ${kind === 'choice' ? `<ol class="ficha-options">${options.map(option).join('')}</ol>`
                : `<label class="ficha-write"><span>${tr('Tu respuesta', 'Your answer')}</span><textarea rows="3" maxlength="800" data-draft ${reply ? 'readonly' : ''} placeholder="${tr('Escríbela con tus palabras. No se guarda ni se envía.', 'Write it in your own words. It isn’t saved or sent.')}">${esc(draft)}</textarea></label>
                ${reply ? `<div class="ficha-answer"><strong>${tr('Para comparar', 'To compare')}</strong><p>${esc(reply.answer)}</p></div>` : ''}`}
        </div>
        <aside class="ficha-margin">${verdict ? `<p class="ficha-verdict">${MARKS[state === 'right' ? 'right' : kind === 'open' ? 'review' : 'wrong']}${verdict}</p>` : ''}${reply?.why ? `<p class="ficha-why">${esc(reply.why)}</p>` : ''}${margin}</aside>
        ${foot ? `<footer class="ficha-foot">${foot}</footer>` : ''}
    </article>`;
}
