// Práctica de una clase en el aula: una pregunta por ficha, con su porqué al margen. Es solo para repasar: no da créditos, no
// cambia el certificado y se puede repetir. Lo que recuerda va en el estado del campus ('solara-demo-practice'):
// { pregunta: { course, lesson, first, last, review, at } }.
import { tr, lang, esc } from './ui.js';
import { calm } from './motion.js';
import { store } from './campus-activity.js';
import { isPhone } from './campus-celular.js';
import { answerPractice, loadPractice, practiceCount } from './lesson-extras.js';
import { MARKS, minute, practiceCard } from './practice-card.js';

const KEY = 'solara-demo-practice';
const readMemory = () => { const saved = store.read(KEY, {}); return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}; };
const remember = (id, entry) => store.write(KEY, { ...readMemory(), [id]: entry });
const say = (pair) => (Array.isArray(pair) ? pair[lang() === 'en' ? 1 : 0] : '');
const questions = (total) => (total === 1 ? tr('1 pregunta', '1 question') : tr(`${total} preguntas`, `${total} questions`));

export const hasPractice = (course, index) => practiceCount(course, index) > 0;
export const practiceTab = (course, index) => `${tr('Práctica', 'Practice')} <span class="tab-count">${practiceCount(course, index)}</span>`;
export const practicePanel = () => `<section class="ws-panel practica" id="ws-practica" role="tabpanel" aria-labelledby="tab-ws-practica" tabindex="0" hidden>
    <h2 class="sr-only">${tr('Práctica', 'Practice')}</h2><div id="practica-ficha"></div><p class="sr-only" role="status" id="practica-status"></p></section>`;
// Lo que se ofrece al terminar el video.
export const practiceInvite = (course, index) => (hasPractice(course, index) ? ` <button class="btn btn-outline btn-small" type="button" data-open-practice>${tr('Practicar', 'Practice')} · ${questions(practiceCount(course, index))}</button>` : '');

// Por clase, por dónde va: sigue ahí al cambiar de idioma o volver a la clase. `queue`: las preguntas de esta vuelta.
const rounds = new Map();

// `leaveEnd` detiene el paso a la clase siguiente; `seek` lleva el video a un segundo.
export function setupPractice(root, course, index, { seek, leaveEnd }) {
    const panel = root.querySelector('#ws-practica');
    if (!panel) return;
    const box = panel.querySelector('#practica-ficha');
    const key = `${course.id}:${index}`;
    const tell = (text) => { panel.querySelector('#practica-status').textContent = text; };
    let list = null;
    let busy = false;

    const round = () => rounds.get(key);
    const start = (queue, { review = false, step = 0 } = {}) => rounds.set(key, { queue, step, review, replies: {} });
    const current = () => list.find((question) => question.id === round().queue[round().step]);

    async function load() {
        box.innerHTML = `<p class="practica-wait">${tr('Cargando las preguntas…', 'Loading the questions…')}</p>`;
        try {
            list = await loadPractice(course, index);
        } catch (error) {
            list = null;
            box.innerHTML = `<div class="practica-wait"><p>${esc(error.message || tr('No pudimos cargar las preguntas.', 'We couldn’t load the questions.'))}</p><button class="btn btn-outline btn-small" type="button" data-retry>${tr('Reintentar', 'Try again')}</button></div>`;
            return;
        }
        const memory = readMemory();
        // El equipo pudo quitar preguntas: lo que se recordaba de ellas ya no sirve.
        const ids = new Set(list.map((question) => question.id));
        const gone = Object.keys(memory).filter((id) => memory[id]?.course === course.id && memory[id]?.lesson === index && !ids.has(id));
        if (gone.length) store.write(KEY, Object.fromEntries(Object.entries(memory).filter(([id]) => !gone.includes(id))));
        if (!round() || round().queue.some((id) => !ids.has(id))) {
            const next = list.findIndex((question) => !memory[question.id]);
            start(list.map((question) => question.id), { step: next < 0 ? list.length : next });
        }
        draw();
    }

    function draw({ focus = false } = {}) {
        if (!list?.length) { box.innerHTML = `<p class="practica-wait">${tr('Esta clase ya no tiene preguntas.', 'This lesson no longer has questions.')}</p>`; return; }
        box.innerHTML = current() ? questionHtml(current()) : summaryHtml();
        if (!focus) return;
        box.querySelector('.ficha-prompt')?.focus({ preventScroll: true });
        // En el celular la ficha que sigue puede empezar más arriba de lo que se ve: se vuelve a su principio.
        const tabs = root.querySelector('.ws-tabs');
        if (isPhone() && box.getBoundingClientRect().top < parseFloat(getComputedStyle(tabs).scrollMarginTop)) tabs.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    }

    function questionHtml(question) {
        const { step, queue, replies, review } = round();
        const { chosen = null, reply = null, draft = '' } = replies[question.id] ?? {};
        const answered = reply && reply.right !== undefined;
        const last = step === queue.length - 1;
        const marked = answered && readMemory()[question.id]?.review;
        const margin = answered
            ? `${question.at === null ? '' : `<button class="ficha-link" type="button" data-minute="${question.at}">${MARKS.play}${tr('Ver el minuto', 'See minute')} ${minute(question.at)}</button>`}
                <button class="ficha-link" type="button" data-review aria-pressed="${Boolean(marked)}">${MARKS.review}${marked ? tr('Marcada para repasar', 'Marked to review') : tr('Marcar para repasar', 'Mark to review')}</button>`
            : reply ? `<p>${tr('Compara las dos y decide tú.', 'Compare the two and decide for yourself.')}</p>`
                : `${question.kind === 'choice' ? `<p class="ficha-keys">${tr(`Elige una opción, o usa las teclas 1 a ${question.options.length}.`, `Choose an option, or use keys 1 to ${question.options.length}.`)}</p>` : `<p>${tr('Piénsala antes de ver la respuesta.', 'Think it through before you see the answer.')}</p>`}
                <p>${tr('Es solo para repasar: no cambia tu certificado ni tus créditos.', 'Just for review: it doesn’t change your certificate or your credits.')}</p>`;
        const foot = answered ? `<button class="ficha-btn" type="button" data-next>${last ? tr('Ver cómo te fue', 'See how you did') : tr('Siguiente pregunta', 'Next question')}</button>`
            : reply ? `<button class="ficha-btn" type="button" data-knew="true">${tr('La sabía', 'I knew it')}</button><button class="ficha-btn is-quiet" type="button" data-knew="false">${tr('Quiero repasarla', 'I’ll review it')}</button>`
                : question.kind === 'open' ? `<button class="ficha-btn" type="button" data-reveal>${tr('Ver la respuesta', 'Show the answer')}</button>` : '';
        return `${review ? `<p class="practica-round">${tr('Repaso', 'Review')}</p>` : ''}${practiceCard({
            number: step + 1, total: queue.length, example: question.example, kind: question.kind, prompt: say(question.prompt), options: question.options.map(say), chosen, draft,
            reply: reply && { right: reply.right, correct: reply.correct, answer: say(reply.answer), why: answered ? say(reply.why) : '' }, margin, foot
        }, { tr, esc })}`;
    }

    // Al terminar: cuántas a la primera y, renglón por renglón, cuáles quedaron para repasar.
    function summaryHtml() {
        const memory = readMemory();
        const first = list.filter((question) => memory[question.id]?.first).length;
        const pending = list.filter((question) => memory[question.id]?.review);
        const row = (question) => {
            const item = memory[question.id];
            const [mark, word] = item?.review ? ['review', tr('Para repasar', 'To review')] : item?.first ? ['right', tr('A la primera', 'First try')] : ['right', tr('Repasada', 'Reviewed')];
            return `<li data-mark="${mark}"><span class="ficha-word">${MARKS[mark]}${word}</span><span>${esc(say(question.prompt))}</span></li>`;
        };
        return `<article class="ficha is-summary"><header class="ficha-head"><span class="ficha-no">${first} / ${list.length}</span><span class="ficha-kind">${tr('a la primera', 'on the first try')}</span></header>
            <div class="ficha-sheet"><h3 class="ficha-prompt" tabindex="-1">${tr(`Acertaste ${first} de ${list.length} a la primera.`, `You got ${first} of ${list.length} on the first try.`)}</h3>
                <ul class="ficha-rows">${list.map(row).join('')}</ul></div>
            <aside class="ficha-margin"><p>${pending.length ? tr('Repasa las que marcaste ahora, o vuelve otro día: seguirán aquí.', 'Review the ones you marked now, or come back another day: they’ll still be here.') : tr('No te queda ninguna por repasar. Puedes repetirlas cuando quieras.', 'You have nothing left to review. You can go through them again any time.')}</p></aside>
            <footer class="ficha-foot">${pending.length ? `<button class="ficha-btn" type="button" data-again="review">${tr('Repasar', 'Review')} ${questions(pending.length)}</button>` : ''}<button class="ficha-btn is-quiet" type="button" data-again="all">${tr('Practicar todas otra vez', 'Practice them all again')}</button></footer></article>`;
    }

    async function answer(question, input) {
        if (busy) return;
        busy = true;
        const mine = round();
        const before = readMemory()[question.id];
        try {
            const reply = await answerPractice(course, index, question.id, input, before);
            if (!reply) { list = null; await load(); return; }
            mine.replies[question.id] = { ...mine.replies[question.id], ...(input.choice === undefined ? {} : { chosen: input.choice }), reply };
            if (reply.entry) remember(question.id, reply.entry);
            if (!panel.isConnected) return;
            draw();
            // El foco queda donde se sigue; el resultado y su porqué se leen en voz alta.
            box.querySelector(input.reveal ? '[data-knew]' : '[data-next]')?.focus({ preventScroll: true });
            tell(input.reveal ? `${tr('Para comparar', 'To compare')}: ${say(reply.answer)}` : [box.querySelector('.ficha-verdict')?.textContent, reply.right || reply.correct === undefined ? '' : `${tr('La correcta es', 'The correct one is')}: ${say(question.options[reply.correct])}`, say(reply.why)].filter(Boolean).join('. '));
        } catch (error) {
            box.querySelector('.ficha-margin')?.insertAdjacentHTML('afterbegin', `<p class="ficha-problem" role="alert">${esc(error.message)}</p>`);
        } finally { busy = false; }
    }

    box.addEventListener('input', (event) => {
        if (event.target.matches('[data-draft]')) (round().replies[current().id] ??= {}).draft = event.target.value;
    });
    box.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        const { option, minute: at, again, knew } = button.dataset;
        if ('retry' in button.dataset) return load();
        if (again) {
            const memory = readMemory();
            start(list.filter((question) => again === 'all' || memory[question.id]?.review).map((question) => question.id), { review: again === 'review' });
            return draw({ focus: true });
        }
        const question = current();
        if (!question) return;
        if (option !== undefined && !button.hasAttribute('aria-disabled')) return answer(question, { choice: Number(option) });
        if ('reveal' in button.dataset) return answer(question, { reveal: true });
        if (knew) return answer(question, { right: knew === 'true' });
        if (at !== undefined) return seek(Number(at));
        if ('next' in button.dataset) { round().step += 1; return draw({ focus: true }); }
        if ('review' in button.dataset) {
            const entry = readMemory()[question.id];
            remember(question.id, { ...entry, review: !entry.review, at: Date.now() });
            draw();
            box.querySelector('[data-review]').focus({ preventScroll: true });
        }
    });
    // Las teclas 1 a 4 eligen, con el foco en cualquier parte de la práctica que no sea para escribir.
    panel.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches('textarea') || !/^[1-4]$/.test(event.key)) return;
        const button = box.querySelector(`[data-option="${event.key - 1}"]:not([aria-disabled])`);
        if (button) { event.preventDefault(); button.click(); }
    });
    // Se piden al abrir la pestaña: quien no practica no las descarga.
    root.addEventListener('aula:panel', (event) => { if (event.detail === 'ws-practica' && !list) load(); });
    root.addEventListener('click', (event) => {
        if (!event.target.closest('[data-open-practice]')) return;
        leaveEnd();
        root.selectTab('ws-practica');
        panel.focus({ preventScroll: true });
        root.querySelector('.ws-tabs').scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    });
}
