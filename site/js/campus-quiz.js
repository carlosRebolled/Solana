// Quiz y cuestionario en el campus: una pregunta por hoja, con el sendero de preguntas arriba, repaso antes de entregar y, al final, la
// hoja corregida. No guarda nada: escribe con `write` (coursework.js), que lo guarda al momento. La página que lo contiene es
// campus-assignments.js, que pasa `ctx`: { id, task, state, draw, submit }. `state`: { mode, step, shown, missing }.
import { tr, lang, esc } from './ui.js';
import { write } from './coursework.js';
import { countWords, isAnswered, LIMITS } from './coursework-rules.js';
import { glyph, points, outOf, shortDate, moment, wordsText, prose } from './campus-work-kit.js';

const say = (item, name) => (lang() === 'en' ? item[`${name}_en`] : item[`${name}_es`]) || item[`${name}_es`] || item[`${name}_en`] || '';
const list = (task) => task.assignment.questionList;
export const editable = (task) => task.assignment.canWork && !task.preview;
const isQuiz = (task) => task.assignment.kind === 'quiz';
const answeredIn = (task) => list(task).filter((question) => isAnswered(task.answers, question)).length;
export const firstBlank = (task) => list(task).findIndex((question) => !isAnswered(task.answers, question));
const HINTS = {
    single: () => tr('Elige una', 'Choose one'), multiple: () => tr('Marca todas las que correspondan', 'Select all that apply'), boolean: () => tr('Verdadero o falso', 'True or false'),
    short: () => tr('Respuesta corta', 'Short answer'), open: () => tr('Escribe tu respuesta', 'Write your answer'), scale: () => tr('Del 1 al 5', 'From 1 to 5')
};
const choicesOf = (question) => (question.type === 'boolean' ? [{ id: 'true', label: tr('Verdadero', 'True') }, { id: 'false', label: tr('Falso', 'False') }]
    : question.type === 'scale' ? [1, 2, 3, 4, 5].map((step) => ({ id: String(step), label: String(step) })) : (question.options ?? []).map((option) => ({ id: option.id, label: say(option, 'text') })));

// Una respuesta en palabras, para el repaso y la hoja corregida.
function answerText(question, answer) {
    if (answer === undefined || answer === null) return '';
    if (question.type === 'scale') return tr(`${answer} de 5`, `${answer} out of 5`);
    if (['short', 'open'].includes(question.type)) return String(answer);
    const chosen = Array.isArray(answer) ? answer : [String(answer)];
    return choicesOf(question).filter((option) => chosen.includes(option.id)).map((option) => option.label).join(' · ');
}

// ---------- En qué pantalla empieza ----------

export function quizStart(task) {
    const sent = task.submissions.length > 0;
    const working = editable(task) && (task.draft || task.dirty);
    if (working) { const blank = firstBlank(task); return { mode: blank < 0 ? 'review' : 'question', step: Math.max(blank, 0) }; }
    return { mode: sent ? 'result' : 'intro', step: 0 };
}
// Lo que obliga a dibujar otra vez la hoja. Escribir una respuesta no está aquí: eso lo pone al día `quizSync`.
export const quizScreen = (task, state) => [state.mode, state.mode === 'question' ? state.step : '', state.shown ?? '', task.assignment.questionsVersion, editable(task), task.submissions.map((row) => row.id + row.status + row.grade).join(), Boolean(task.submissions[0]?.results), state.mode === 'review' ? JSON.stringify([task.answers, state.missing]) : ''].join('|');

export function quizView(task, state) {
    if (state.mode === 'intro') return introView(task);
    if (state.mode === 'review') return reviewView(task, state);
    if (state.mode === 'result') return resultView(task, state);
    return questionView(task, state);
}

// ---------- Portada ----------

function introView(task) {
    const { assignment, preview } = task;
    const total = assignment.questions;
    const facts = isQuiz(task) ? [
        assignment.attempts ? (assignment.attempts === 1 ? tr('Tienes un solo intento.', 'You have one attempt.') : tr(`Tienes ${assignment.attempts} intentos y cuenta tu mejor nota.`, `You have ${assignment.attempts} attempts and your best grade counts.`)) : tr('Puedes repetirlo las veces que quieras. Cuenta tu mejor nota.', 'You can take it as many times as you like. Your best grade counts.'),
        assignment.passGrade ? tr(`Se aprueba con ${assignment.passGrade} de 100.`, `You pass with ${assignment.passGrade} out of 100.`) : '',
        { submit: tr('Al entregar ves qué acertaste y por qué.', 'When you submit, you see what you got right and why.'), exhausted: tr('Las respuestas correctas se muestran cuando uses todos tus intentos.', 'The correct answers are shown once you use all your attempts.'), never: tr('Al entregar ves tu nota. Las respuestas correctas no se muestran.', 'When you submit, you see your grade. The correct answers are not shown.') }[assignment.showAnswers]
    ] : [tr('No lleva nota. El equipo lee tus respuestas y puede dejarte un comentario.', 'It isn’t graded. The team reads your answers and may leave you a comment.')];
    facts.push(tr('Cada respuesta se guarda sola: puedes salir y seguir otro día.', 'Each answer saves on its own: you can leave and pick it up another day.'));
    const text = tr(assignment.instructionsEs, assignment.instructionsEn);
    return `<section class="hoja is-cover" aria-labelledby="quiz-title">
        <header class="hoja-head"><span class="hoja-no">${total}</span><span>${total === 1 ? tr('pregunta', 'question') : tr('preguntas', 'questions')}${assignment.points ? ` · ${points(assignment.points)}` : ''}</span></header>
        <div class="hoja-body"><h2 class="hoja-title" id="quiz-title" tabindex="-1">${isQuiz(task) ? tr('Antes de empezar', 'Before you start') : tr('Queremos leerte', 'We’d like to hear from you')}</h2>
            ${text ? `<div class="hoja-prose">${prose(text)}</div>` : ''}
            <ul class="hoja-facts">${facts.filter(Boolean).map((fact) => `<li>${glyph('tick')}<span>${fact}</span></li>`).join('')}</ul></div>
        <footer class="hoja-foot">${editable(task) || preview ? `<button class="hoja-btn" type="button" data-quiz="start">${preview ? tr('Ver las preguntas', 'See the questions') : tr('Empezar', 'Start')}${glyph('next')}</button>` : ''}</footer>
    </section>`;
}

// ---------- Una pregunta ----------

const mapWord = (task, question) => (isAnswered(task.answers, question) ? tr('respondida', 'answered') : tr('sin responder', 'not answered'));
const mapView = (task, state) => `<nav class="quiz-map" aria-label="${tr('Mapa de preguntas', 'Question map')}"${list(task).length > 12 ? ' data-long' : ''}><ol>${list(task).map((question, index) => `<li>
    <button type="button" data-step="${index}" data-key="map-${index}" data-answered="${isAnswered(task.answers, question)}"${state.mode === 'question' && index === state.step ? ' aria-current="step"' : ''} aria-label="${tr('Pregunta', 'Question')} ${index + 1}, ${mapWord(task, question)}"><span aria-hidden="true">${index + 1}</span></button></li>`).join('')}
    <li><button type="button" class="is-end" data-quiz="review" data-key="map-end"${state.mode === 'review' ? ' aria-current="step"' : ''}>${glyph('tick')}<span>${tr('Revisar', 'Review')}</span></button></li></ol></nav>`;

function field(task, question) {
    const value = task.answers[question.id];
    const off = editable(task) ? '' : ' disabled';
    if (question.type === 'short') return `<label class="hoja-write"><span>${tr('Tu respuesta', 'Your answer')}</span><input type="text" data-answer="${esc(question.id)}" data-key="answer" maxlength="${LIMITS.short}" autocomplete="off" autocapitalize="off" value="${esc(value ?? '')}"${off}></label>`;
    if (question.type === 'open') return `<label class="hoja-write"><span>${tr('Tu respuesta', 'Your answer')}</span><textarea data-answer="${esc(question.id)}" data-key="answer" rows="6" maxlength="${LIMITS.open}"${off}>${esc(value ?? '')}</textarea></label><p class="hoja-count" data-count>${wordsText(countWords(value))}</p>`;
    const many = question.type === 'multiple';
    const picked = (id) => (many ? value?.includes(id) : value !== undefined && String(value) === id);
    const options = choicesOf(question);
    return `${question.type === 'scale' ? `<p class="scale-ends"><span>1 · ${esc(say(question, 'low') || tr('Muy poco', 'Very little'))}</span><span>5 · ${esc(say(question, 'high') || tr('Mucho', 'A lot'))}</span></p>` : ''}
        <div class="hoja-options" role="${many ? 'group' : 'radiogroup'}" aria-labelledby="quiz-title" data-type="${question.type}">${options.map((option, index) => `<label class="hoja-option">
            <input type="${many ? 'checkbox' : 'radio'}" name="answer" value="${esc(option.id)}" data-answer="${esc(question.id)}" data-key="option-${index}"${picked(option.id) ? ' checked' : ''}${off}>
            <span class="hoja-key" aria-hidden="true"><span>${index + 1}</span>${glyph('tick')}</span>${question.type === 'scale' ? '' : `<span class="hoja-text">${esc(option.label)}</span>`}</label>`).join('')}</div>`;
}

function questionView(task, state) {
    const question = list(task)[state.step];
    const last = state.step === list(task).length - 1;
    const keys = choicesOf(question).length;
    const worth = isQuiz(task) ? (question.points ? points(question.points) : tr('Sin puntos', 'No points')) : question.required ? tr('Obligatoria', 'Required') : tr('Opcional', 'Optional');
    return `${mapView(task, state)}
        <section class="hoja" aria-labelledby="quiz-title">
        <header class="hoja-head"><span class="hoja-no">${state.step + 1}<small> / ${list(task).length}</small></span><span>${HINTS[question.type]()}</span><span class="hoja-worth">${worth}</span></header>
        <div class="hoja-body"><h2 class="hoja-title" id="quiz-title" tabindex="-1"><span class="sr-only">${tr(`Pregunta ${state.step + 1} de ${list(task).length}.`, `Question ${state.step + 1} of ${list(task).length}.`)} </span>${esc(say(question, 'text'))}</h2>${field(task, question)}</div>
        <footer class="hoja-foot">
            <button class="hoja-btn" type="button" data-quiz="next" data-key="next">${last ? tr('Revisar mis respuestas', 'Review my answers') : tr('Siguiente', 'Next')}${glyph('next')}</button>
            <button class="hoja-btn is-quiet" type="button" data-quiz="prev" data-key="prev"${state.step ? '' : ' disabled'}>${glyph('prev')}${tr('Anterior', 'Previous')}</button>
            ${keys && editable(task) ? `<button class="hoja-link" type="button" data-quiz="clear" data-key="clear" hidden>${tr('Borrar mi respuesta', 'Clear my answer')}</button>` : ''}
            <span class="hoja-saved" data-saved></span>
        </footer></section>
        <p class="quiz-keys">${keys ? tr(`Con el teclado: <kbd>1</kbd> a <kbd>${keys}</kbd> elige, <kbd>Enter</kbd> sigue y <kbd>←</kbd> <kbd>→</kbd> cambian de pregunta.`, `With the keyboard: <kbd>1</kbd> to <kbd>${keys}</kbd> choose, <kbd>Enter</kbd> goes on and <kbd>←</kbd> <kbd>→</kbd> change the question.`)
        : question.type === 'open' ? tr('Con el teclado: <kbd>Ctrl</kbd> + <kbd>Enter</kbd> pasa a la siguiente.', 'With the keyboard: <kbd>Ctrl</kbd> + <kbd>Enter</kbd> goes to the next one.') : tr('Con el teclado: <kbd>Enter</kbd> pasa a la siguiente.', 'With the keyboard: <kbd>Enter</kbd> goes to the next one.')}</p>`;
}

// ---------- Repaso ----------

function reviewView(task, state) {
    const questions = list(task);
    const done = answeredIn(task);
    const blank = questions.length - done;
    const missing = new Set(state.missing ?? []);
    const needed = questions.filter((question) => question.required && !isAnswered(task.answers, question)).length;
    const left = task.assignment.left;
    const note = !blank ? tr('Respondiste todo. Puedes cambiar lo que quieras antes de entregar.', 'You answered everything. You can change anything before you submit.')
        : isQuiz(task) ? (blank === 1 ? tr('Te falta una. Una pregunta en blanco vale 0.', 'One is still blank. A blank question counts as 0.') : tr(`Te faltan ${blank}. Una pregunta en blanco vale 0.`, `${blank} are still blank. A blank question counts as 0.`))
            : needed ? (needed === 1 ? tr('Falta una pregunta obligatoria.', 'One required question is still blank.') : tr(`Faltan ${needed} preguntas obligatorias.`, `${needed} required questions are still blank.`)) : tr('Lo que quedó en blanco es opcional.', 'What you left blank is optional.');
    return `${mapView(task, state)}
        <section class="hoja is-review" aria-labelledby="quiz-title">
        <header class="hoja-head"><span class="hoja-no">${done}<small> / ${questions.length}</small></span><span>${tr('respondidas', 'answered')}</span>${isQuiz(task) && left !== null ? `<span class="hoja-worth">${left === 1 ? tr('Es tu último intento', 'This is your last attempt') : tr(`Intento ${task.attempt} de ${task.assignment.attempts}`, `Attempt ${task.attempt} of ${task.assignment.attempts}`)}</span>` : ''}</header>
        <div class="hoja-body"><h2 class="hoja-title" id="quiz-title" tabindex="-1">${tr('Revisa antes de entregar', 'Check before you submit')}</h2><p class="hoja-note">${note}</p>
            <ol class="review-list">${questions.map((question, index) => {
                const text = answerText(question, task.answers[question.id]);
                return `<li${missing.has(question.id) ? ' data-missing' : ''}><span class="review-no" aria-hidden="true">${index + 1}</span><div><p>${esc(say(question, 'text'))}</p><p class="review-answer"${text ? '' : ' data-blank'}>${text ? esc(text) : tr('Sin responder', 'Not answered')}</p></div>
                    <button class="hoja-link" type="button" data-step="${index}" data-key="review-${index}">${text ? tr('Cambiar', 'Change') : tr('Responder', 'Answer')}<span class="sr-only"> ${tr('pregunta', 'question')} ${index + 1}</span></button></li>`;
            }).join('')}</ol><p class="hoja-problem" data-problem role="alert"></p></div>
        <footer class="hoja-foot"><button class="hoja-btn" type="button" data-submit data-key="submit"${editable(task) ? '' : ' disabled'}>${isQuiz(task) ? tr('Entregar el quiz', 'Submit the quiz') : tr('Enviar mis respuestas', 'Send my answers')}</button>
            <button class="hoja-btn is-quiet" type="button" data-step="${questions.length - 1}" data-key="prev">${glyph('prev')}${tr('Volver a las preguntas', 'Back to the questions')}</button><span class="hoja-saved" data-saved></span></footer>
    </section>`;
}

// ---------- La hoja corregida ----------

// La nota como la pone un docente: el número encerrado a lápiz.
export const circled = (grade, label) => `<p class="hoja-grade"><span class="sr-only">${label}</span><svg viewBox="0 0 160 104" aria-hidden="true"><path d="M118 14C84 2 26 10 13 42c-12 31 30 52 72 50 41-2 70-23 64-50C143 17 98 6 56 15"/></svg><strong aria-hidden="true">${grade}</strong></p>`;

function mark(question, result, answer) {
    if (!isAnswered({ [question.id]: answer }, question) || answer === undefined) return ['blank', 'dash', tr('Sin responder', 'Not answered')];
    if (result.correct === true) return ['right', 'tick', tr('Correcta', 'Right')];
    if (result.correct === false) return ['wrong', 'cross', tr('Para repasar', 'To review')];
    if (result.points === null) return ['wait', 'clock', tr('La lee el equipo', 'The team will read it')];
    return [result.points >= result.max ? 'right' : 'part', result.points >= result.max ? 'tick' : 'dash', outOf(result.points, result.max)];
}
function correction(question, index, sent) {
    const answer = sent.answers[question.id];
    const result = sent.results?.[question.id];
    const solution = sent.solutions?.[question.id];
    const [tone, sign, word] = result ? mark(question, result, answer) : ['', '', ''];
    const right = solution?.answer === undefined ? '' : question.type === 'short' ? solution.answer.slice(0, 2).join(tr(' o ', ' or ')) : answerText(question, question.type === 'boolean' ? solution.answer : question.type === 'single' ? solution.answer[0] : solution.answer);
    const why = solution && say(solution, 'explain');
    const text = answerText(question, answer);
    // Se tacha solo lo que estaba mal: en una de varias, lo acertado queda igual.
    const several = question.type === 'multiple' && Array.isArray(solution?.answer) && Array.isArray(answer);
    const given = !text ? tr('La dejaste en blanco', 'You left it blank')
        : several ? choicesOf(question).filter((option) => answer.includes(option.id)).map((option) => (solution.answer.includes(option.id) ? esc(option.label) : `<del>${esc(option.label)}</del>`)).join(' · ')
            : tone === 'wrong' && question.type !== 'multiple' ? `<del>${esc(text)}</del>` : esc(text);
    return `<li class="fix"${tone ? ` data-mark="${tone}"` : ''}><span class="fix-no" aria-hidden="true">${index + 1}</span>
        <div class="fix-body"><h3>${esc(say(question, 'text'))}</h3>
            <dl><div><dt>${tr('Tu respuesta', 'Your answer')}</dt><dd>${given}</dd></div>
            ${right && tone !== 'right' ? `<div class="is-right"><dt>${tr('La correcta', 'Correct answer')}</dt><dd>${esc(right)}</dd></div>` : ''}</dl>
            ${why ? `<p class="fix-why">${esc(why)}</p>` : ''}</div>
        ${word ? `<p class="fix-word">${glyph(sign)}${word}</p>` : ''}</li>`;
}

export const shownOf = (task, state) => task.submissions.find((row) => row.id === state.shown) ?? task.submissions[0];
function resultView(task, state) {
    const sent = shownOf(task, state);
    const { assignment } = task;
    const quiz = isQuiz(task);
    const rows = sent.questions.map((question, index) => ({ question, index, tone: sent.results ? mark(question, sent.results[question.id], sent.answers[question.id])[0] : '' }));
    const review = rows.filter((row) => ['wrong', 'blank', 'part'].includes(row.tone));
    const good = rows.filter((row) => row.tone === 'right');
    const wait = rows.filter((row) => row.tone === 'wait');
    const waiting = quiz && sent.grade === null;
    const left = assignment.left;
    const more = editable(task) && quiz ? (left === null ? tr('Puedes repetirlo cuando quieras. Cuenta tu mejor nota.', 'You can take it again whenever you like. Your best grade counts.') : left === 1 ? tr('Te queda un intento. Cuenta tu mejor nota.', 'You have one attempt left. Your best grade counts.') : tr(`Te quedan ${left} intentos. Cuenta tu mejor nota.`, `You have ${left} attempts left. Your best grade counts.`)) : '';
    const title = !quiz ? (sent.status === 'graded' ? tr('El equipo ya leyó tus respuestas', 'The team has read your answers') : tr('Recibimos tus respuestas', 'We received your answers'))
        : waiting ? tr('El equipo está leyendo tu respuesta', 'The team is reading your answer') : sent.grade === 100 ? tr('Todo correcto', 'Everything right')
            : sent.passed === true ? tr('Aprobaste', 'You passed') : sent.passed === false ? tr('Todavía no llegas al mínimo', 'You’re not at the minimum yet') : tr('Quiz entregado', 'Quiz submitted');
    const lines = [
        quiz && !waiting ? `${tr('Sumaste', 'You scored')} ${outOf(sent.points, sent.maxPoints)}.${assignment.passGrade ? ` ${tr(`Se aprueba con ${assignment.passGrade} de 100.`, `You pass with ${assignment.passGrade} out of 100.`)}` : ''}` : '',
        waiting ? tr('Hay una respuesta escrita que califica una persona. Te avisamos en la campana cuando esté tu nota.', 'One written answer is graded by a person. You’ll get a notification when your grade is ready.') : '',
        !quiz && sent.status !== 'graded' ? tr('Alguien del equipo las va a leer. Si te deja un comentario, te avisamos en la campana.', 'Someone on the team will read them. If they leave you a comment, you’ll get a notification.') : '', more,
        quiz && !sent.results ? { exhausted: tr('Las respuestas correctas se muestran cuando uses todos tus intentos.', 'The correct answers are shown once you use all your attempts.'), never: tr('En este quiz no se muestran las respuestas correctas.', 'This quiz doesn’t show the correct answers.') }[assignment.showAnswers] ?? '' : ''
    ];
    const lesson = assignment.lesson ? `#curso/${encodeURIComponent(assignment.course)}/${assignment.lesson}` : `#curso/${encodeURIComponent(assignment.course)}`;
    const group = (name, items, text = '') => (items.length ? `<section class="fix-group"><h2>${name} <span>${items.length}</span></h2>${text ? `<p class="hoja-note">${text}</p>` : ''}<ol class="fixes">${items.map((row) => correction(row.question, row.index, sent)).join('')}</ol></section>` : '');
    return `<section class="hoja is-result" aria-labelledby="quiz-title">
        <header class="hoja-head"><span class="hoja-no">${esc(sent.number)}</span><span>${moment(sent.submittedAt)}</span>${sent.late ? `<span class="hoja-worth">${tr('Fuera de fecha', 'Late')}</span>` : ''}</header>
        <div class="hoja-body"><div class="result-top">${quiz && !waiting ? circled(sent.grade, tr(`Nota: ${sent.grade} de 100.`, `Grade: ${sent.grade} out of 100.`)) : ''}
            <div><h2 class="hoja-title" id="quiz-title" tabindex="-1">${title}</h2>${lines.filter(Boolean).map((line) => `<p class="hoja-note">${line}</p>`).join('')}</div></div>
            ${sent.feedback ? `<div class="hoja-comment"><h3>${tr('Comentario del equipo', 'Comment from the team')}</h3>${prose(sent.feedback)}</div>` : ''}
            ${sent.results ? `${group(tr('Para repasar', 'To review'), review)}${group(tr('Por leer', 'Waiting to be read'), wait)}${group(tr('Lo que ya sabes', 'What you already know'), good)}` : group(tr('Lo que respondiste', 'What you answered'), rows)}</div>
        <footer class="hoja-foot">${editable(task) ? `<button class="hoja-btn" type="button" data-quiz="again" data-key="again">${quiz ? tr('Intentarlo otra vez', 'Try again') : tr('Cambiar mis respuestas', 'Change my answers')}</button>` : ''}
            <a class="hoja-btn is-quiet" href="${lesson}">${assignment.lesson ? tr(`Volver a la clase ${assignment.lesson}`, `Back to lesson ${assignment.lesson}`) : tr('Volver al curso', 'Back to the course')}</a><a class="hoja-link" href="#tareas">${tr('Ver mis tareas', 'See my assignments')}</a></footer>
    </section>`;
}
// Los intentos, para la columna de al lado.
export const attemptLine = (row, kind) => (kind !== 'quiz' ? shortDate(row.submittedAt) : `${tr('Intento', 'Attempt')} ${row.attempt} · ${shortDate(row.submittedAt)}`);

// ---------- Lo que cambia mientras se responde ----------

export function quizSync(root, task, state) {
    for (const [index, question] of list(task).entries()) {
        const button = root.querySelector(`.quiz-map [data-step="${index}"]`);
        if (!button) continue;
        button.dataset.answered = isAnswered(task.answers, question);
        button.setAttribute('aria-label', `${tr('Pregunta', 'Question')} ${index + 1}, ${mapWord(task, question)}`);
    }
    if (state.mode !== 'question') return;
    const question = list(task)[state.step];
    const value = task.answers[question.id];
    for (const input of root.querySelectorAll('[data-answer]')) {
        if (input.type === 'radio') input.checked = value !== undefined && String(value) === input.value;
        else if (input.type === 'checkbox') input.checked = Boolean(value?.includes(input.value));
        else if (input !== document.activeElement && input.value !== (value ?? '')) input.value = value ?? '';
        input.disabled = !editable(task) || task.submitting;
    }
    const clear = root.querySelector('[data-quiz="clear"]');
    if (clear) clear.hidden = value === undefined;
    const total = root.querySelector('[data-count]');
    if (total) total.textContent = wordsText(countWords(value));
}

export function quizInput(event, { id, task }) {
    const input = event.target;
    const question = list(task).find((entry) => entry.id === input.dataset.answer);
    if (!question) return;
    const value = question.type === 'multiple' ? [...input.closest('.hoja-options').querySelectorAll('input:checked')].map((node) => node.value)
        : question.type === 'boolean' ? input.value === 'true' : question.type === 'scale' ? Number(input.value) : input.value;
    write(id, { answers: { [question.id]: typeof value === 'string' && !value.trim() ? '' : value } });
}

const go = (ctx, step) => { Object.assign(ctx.state, step >= list(ctx.task).length ? { mode: 'review' } : { mode: 'question', step: Math.max(step, 0) }); ctx.draw({ focus: 'quiz-title' }); };
export function quizClick(event, ctx) {
    const button = event.target.closest('[data-quiz], [data-step]');
    if (!button || button.disabled) return false;
    const { task, state } = ctx;
    const { quiz, step } = button.dataset;
    if (step !== undefined) go(ctx, Number(step));
    if (quiz === 'start') go(ctx, Math.max(firstBlank(task), 0));
    if (quiz === 'next') go(ctx, state.step + 1);
    if (quiz === 'prev') go(ctx, state.step - 1);
    if (quiz === 'review') go(ctx, list(task).length);
    if (quiz === 'again') { state.shown = null; go(ctx, 0); }
    if (quiz === 'clear') { write(ctx.id, { answers: { [list(task)[state.step].id]: undefined } }); document.getElementById('quiz-title')?.focus({ preventScroll: true }); }
    return true;
}

// 1 a 9 eligen; Enter sigue; ← y → cambian de pregunta. Arriba y abajo quedan para moverse entre las opciones, como siempre.
export function quizKeys(event, ctx) {
    if (ctx.state.mode !== 'question' || event.altKey || event.shiftKey) return;
    const { target, key } = event;
    const writing = target.matches('textarea, input[type="text"]');
    const next = () => { event.preventDefault(); go(ctx, ctx.state.step + 1); };
    if (key === 'Enter') {
        if (target.matches('textarea') ? event.ctrlKey || event.metaKey : !target.closest('button, a')) next();
        return;
    }
    if (writing || event.ctrlKey || event.metaKey) return;
    if (key === 'ArrowRight') next();
    else if (key === 'ArrowLeft') { event.preventDefault(); if (ctx.state.step) go(ctx, ctx.state.step - 1); } else if (/^[1-9]$/.test(key)) {
        const input = ctx.root.querySelectorAll('.hoja-options input')[key - 1];
        if (!input || input.disabled) return;
        event.preventDefault();
        input.focus({ preventScroll: true });
        input.click();
    }
}
