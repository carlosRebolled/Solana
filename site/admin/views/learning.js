// Vistas de los subtítulos y de las preguntas de práctica de una clase: dos bloques en la ventana de la clase y una ventana
// para cada cosa, con su vista previa.
import { esc, duration, plural, pill } from '../core/format.js';
import { field, formFoot } from '../core/html.js';
import { tr, inLang, lang } from '../core/language.js';
import { minute, practiceCard } from '../../js/practice-card.js';
import { PRACTICE_LIMITS } from '../../js/practice-rules.js';

export const CAPTION_LANGUAGES = ['en', 'es'];
export const languageName = (language) => (language === 'es' ? tr('Español', 'Spanish') : tr('Inglés', 'English'));
const lines = (total) => plural(total, ...tr(['línea', 'líneas'], ['line', 'lines']));
const time = (seconds) => minute(Math.max(0, seconds ?? 0));

// ---------- En la ventana de la clase ----------

export const captionsBlock = (lesson, note = '') => {
    const row = (language) => {
        const caption = (lesson.captions ?? []).find((item) => item.language === language);
        const name = languageName(language);
        const late = caption && lesson.duration_s && caption.ends_at > lesson.duration_s + 2;
        return `<li data-cc="${language}"><span><strong>${name}</strong><span class="adm-muted adm-small">${caption ? tr(`${lines(caption.lines)}, hasta ${time(caption.ends_at)}`, `${lines(caption.lines)}, up to ${time(caption.ends_at)}`) : tr('Sin subtítulos', 'No subtitles')}</span>${late ? `<span class="adm-small adm-learn-warn">${tr(`El video dura ${duration(lesson.duration_s)}: ¿son de este video?`, `The video is ${duration(lesson.duration_s)} long: are they for this video?`)}</span>` : ''}</span>
            <span class="adm-learn-actions"><button class="adm-btn ghost sm" type="button" data-captions aria-label="${caption ? tr(`Editar subtítulos en ${name.toLowerCase()}`, `Edit ${name} subtitles`) : tr(`Agregar subtítulos en ${name.toLowerCase()}`, `Add ${name} subtitles`)}">${caption ? tr('Editar', 'Edit') : tr('Agregar', 'Add')}</button>${caption ? `<button class="adm-btn ghost sm" type="button" data-uncaption aria-label="${tr(`Quitar subtítulos en ${name.toLowerCase()}`, `Remove ${name} subtitles`)}">${tr('Quitar', 'Remove')}</button>` : ''}</span></li>`;
    };
    return `<span class="adm-label">${tr('Subtítulos', 'Subtitles')}</span><ul class="adm-learn">${CAPTION_LANGUAGES.map(row).join('')}</ul>
        <small class="adm-muted" role="status" data-learn-status>${note ? esc(note) : tr('Archivos .vtt o .srt. En el campus también se leen como transcripción. Se guardan al momento.', '.vtt or .srt files. In the campus they can also be read as a transcript. They are saved right away.')}</small>`;
};

const answers = (question) => (!question.answered ? tr('Nadie la ha respondido todavía', 'Nobody has answered it yet')
    : tr(`La ${question.answered === 1 ? 'respondió 1 persona' : `respondieron ${question.answered} personas`} · ${Math.round((question.first_right / question.answered) * 100)} % bien a la primera`, `Answered by ${question.answered === 1 ? '1 person' : `${question.answered} people`} · ${Math.round((question.first_right / question.answered) * 100)}% right the first time`));
const UP = '<svg class="adm-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg>';
const DOWN = UP.replace('m6 14 6-6 6 6', 'm6 10 6 6 6-6');

// `list` es null mientras llegan.
export const questionsBlock = (list, note = '') => {
    const row = (question, index) => {
        const title = esc(inLang(question, 'prompt'));
        return `<li data-question="${esc(question.id)}"><span class="adm-lesson-move"><button class="adm-btn ghost sm" type="button" data-shift="-1" ${index === 0 ? 'disabled' : ''} aria-label="${tr('Subir', 'Move up')}: ${title}">${UP}</button><span class="pos">${index + 1}</span><button class="adm-btn ghost sm" type="button" data-shift="1" ${index === list.length - 1 ? 'disabled' : ''} aria-label="${tr('Bajar', 'Move down')}: ${title}">${DOWN}</button></span>
            <span><strong>${title}</strong><span class="adm-muted adm-small">${question.kind === 'open' ? tr('Respuesta abierta', 'Open answer') : tr(`${question.options.length} opciones`, `${question.options.length} options`)} · ${answers(question)}</span>${question.example ? pill(tr('Ejemplo', 'Example')) : ''}</span>
            <span class="adm-learn-actions"><button class="adm-btn ghost sm" type="button" data-edit-question aria-label="${tr('Editar', 'Edit')}: ${title}">${tr('Editar', 'Edit')}</button><button class="adm-btn ghost sm" type="button" data-unquestion aria-label="${tr('Quitar', 'Remove')}: ${title}">${tr('Quitar', 'Remove')}</button></span></li>`;
    };
    const full = list && list.length >= PRACTICE_LIMITS.questions;
    return `<span class="adm-label">${tr('Preguntas de práctica', 'Practice questions')}</span>${!list ? `<p class="adm-muted adm-small">${tr('Cargando las preguntas…', 'Loading the questions…')}</p>`
        : `${list.length ? `<ol class="adm-learn is-questions">${list.map(row).join('')}</ol>` : ''}
        ${full ? '' : `<button class="adm-btn ghost sm" type="button" data-new-question>${tr('Agregar pregunta', 'Add question')}</button>`}`}
        <small class="adm-muted" role="status" data-learn-status>${note ? esc(note) : full ? tr(`Llegaste al máximo de ${PRACTICE_LIMITS.questions} preguntas.`, `You’ve reached the limit of ${PRACTICE_LIMITS.questions} questions.`) : tr('Salen en la pestaña «Práctica» de la clase. Son para repasar: no dan créditos ni cambian el certificado. Se guardan al momento.', 'They appear in the lesson’s “Practice” tab. They are for review: they give no credits and don’t change the certificate. They are saved right away.')}</small>`;
};

export const learningBlocks = (lesson) => (lesson
    ? `<div class="wide" data-learn="captions">${captionsBlock(lesson)}</div><div class="wide" data-learn="questions">${questionsBlock(null)}</div>`
    : `<div class="wide"><span class="adm-label">${tr('Subtítulos y preguntas de práctica', 'Subtitles and practice questions')}</span><p class="adm-muted adm-small">${tr('Guarda la clase primero; después podrás agregarlos.', 'Save the lesson first; then you can add them.')}</p></div>`);

// ---------- Ventana de los subtítulos ----------

export const captionsForm = (lesson, language, text) => `<form novalidate><h2>${tr(`Subtítulos en ${languageName(language).toLowerCase()}`, `${languageName(language)} subtitles`)}</h2>
    <p class="adm-muted adm-small">${esc(inLang(lesson))}</p>
    <div class="adm-learn-split"><div>
        <label class="adm-btn ghost sm adm-file-pick">${tr('Elegir archivo .vtt o .srt', 'Choose a .vtt or .srt file')}<input type="file" class="sr-only" accept=".vtt,.srt,text/vtt" data-captions-file></label>
        ${field('text', tr('O pega aquí su contenido', 'Or paste its contents here'), text, { type: 'textarea', attrs: `rows="14" spellcheck="false" autofocus placeholder="${tr('1&#10;00:00:01,000 --> 00:00:04,000&#10;Hola. En esta clase…', '1&#10;00:00:01,000 --> 00:00:04,000&#10;Hello. In this lesson…')}"` })}
    </div><section class="adm-learn-preview" aria-label="${tr('Vista previa', 'Preview')}" data-preview></section></div>
    ${formFoot(tr('Guardar', 'Save'))}</form>`;

// `read`: lo que devuelve parseCaptions. `written`: si hay algo escrito.
export const captionsPreview = ({ cues, problem }, written, length) => {
    if (!written) return `<h3>${tr('Vista previa', 'Preview')}</h3><p class="adm-muted">${tr('Aquí verás cada línea con su minuto, como en la transcripción del campus.', 'Here you’ll see each line with its time, as in the campus transcript.')}</p>`;
    if (problem) return `<h3>${tr('Hay algo por corregir', 'Something needs fixing')}</h3><p class="adm-learn-warn">${esc(problem)}</p>`;
    const end = Math.max(...cues.map((cue) => cue.end));
    return `<h3>${lines(cues.length)}, ${tr('hasta', 'up to')} ${time(end)}</h3>
        ${length && end > length + 2 ? `<p class="adm-learn-warn">${tr(`El video dura ${duration(length)}. Revisa que estos subtítulos sean de este video.`, `The video is ${duration(length)} long. Check that these subtitles are for this video.`)}</p>` : ''}
        <ol tabindex="0" aria-label="${tr('Líneas', 'Lines')}">${cues.slice(0, 300).map((cue) => `<li><span>${time(cue.start)}</span><span>${esc(cue.text)}</span></li>`).join('')}</ol>
        ${cues.length > 300 ? `<p class="adm-muted adm-small">${tr(`Se muestran las primeras 300 de ${cues.length}.`, `Showing the first 300 of ${cues.length}.`)}</p>` : ''}`;
};

// ---------- Ventana de una pregunta ----------

const optionRow = (option, index, total, answer) => `<li data-row><label class="adm-learn-right"><input type="radio" name="answer" value="${index}" ${answer === index ? 'checked' : ''}><span>${tr(`Opción ${index + 1}: es la correcta`, `Option ${index + 1} is correct`)}</span></label>
    ${field(`option_${index}_en`, tr('Inglés', 'English'), option.en, { attrs: `maxlength="${PRACTICE_LIMITS.option}"` })}${field(`option_${index}_es`, tr('Español', 'Spanish'), option.es, { attrs: `maxlength="${PRACTICE_LIMITS.option}"` })}
    ${total > 2 ? `<button class="adm-btn ghost sm" type="button" data-unoption="${index}" aria-label="${tr(`Quitar la opción ${index + 1}`, `Remove option ${index + 1}`)}">${tr('Quitar', 'Remove')}</button>` : ''}</li>`;
// Las opciones o la respuesta abierta, según el tipo.
export const answerFields = (question) => (question.kind === 'open'
    ? `${field('answer_en', tr('Respuesta para comparar (inglés)', 'Answer to compare with (English)'), question.answer_en, { type: 'textarea', attrs: `rows="4" maxlength="${PRACTICE_LIMITS.answer}"` })}${field('answer_es', tr('Respuesta para comparar (español)', 'Answer to compare with (Spanish)'), question.answer_es, { type: 'textarea', attrs: `rows="4" maxlength="${PRACTICE_LIMITS.answer}"` })}`
    : `<div class="wide"><ol class="adm-learn-options">${question.options.map((option, index) => optionRow(option, index, question.options.length, question.answer)).join('')}</ol>
        ${question.options.length < PRACTICE_LIMITS.options ? `<button class="adm-btn ghost sm" type="button" data-add-option>${tr('Agregar opción', 'Add option')}</button>` : ''}</div>`);

export const blankQuestion = () => ({ kind: 'choice', prompt_en: '', prompt_es: '', options: [{ en: '', es: '' }, { en: '', es: '' }, { en: '', es: '' }], answer: null, answer_en: '', answer_es: '', why_en: '', why_es: '', at_s: null });

const kind = (value, text, now) => `<label class="adm-check"><input type="radio" name="kind" value="${value}" ${now === value ? 'checked' : ''}><span>${text}</span></label>`;
export const questionForm = (question, isNew) => `<form novalidate><h2>${isNew ? tr('Nueva pregunta de práctica', 'New practice question') : tr('Editar pregunta de práctica', 'Edit practice question')}</h2>
    <div class="adm-learn-split"><div class="adm-form is-pairs">
        <div class="wide adm-learn-kinds" role="radiogroup" aria-label="${tr('Tipo de pregunta', 'Type of question')}">${kind('choice', tr('Opción múltiple', 'Multiple choice'), question.kind)}${kind('open', tr('Respuesta abierta', 'Open answer'), question.kind)}</div>
        ${field('prompt_en', tr('Pregunta (inglés)', 'Question (English)'), question.prompt_en, { type: 'textarea', attrs: `rows="3" maxlength="${PRACTICE_LIMITS.prompt}" autofocus` })}
        ${field('prompt_es', tr('Pregunta (español)', 'Question (Spanish)'), question.prompt_es, { type: 'textarea', attrs: `rows="3" maxlength="${PRACTICE_LIMITS.prompt}"` })}
        <div class="wide adm-form is-pairs" data-answers>${answerFields(question)}</div>
        ${field('why_en', tr('Explicación (inglés)', 'Explanation (English)'), question.why_en, { type: 'textarea', attrs: `rows="3" maxlength="${PRACTICE_LIMITS.why}"` })}
        ${field('why_es', tr('Explicación (español)', 'Explanation (Spanish)'), question.why_es, { type: 'textarea', attrs: `rows="3" maxlength="${PRACTICE_LIMITS.why}"` })}
        ${field('at_s', tr('Minuto del video donde se explica', 'Time in the video where it’s explained'), question.at_s === null ? '' : time(question.at_s), { wide: true, attrs: 'inputmode="numeric" maxlength="8" placeholder="2:14"', help: tr('Opcional. Quien se equivoque podrá ir directo a ese minuto.', 'Optional. People who get it wrong can jump straight to it.') })}
        <p class="wide adm-muted adm-small">${tr('Lo que quede vacío en un idioma se muestra en el otro. Al cambiar la respuesta correcta o el número de opciones, las cuentas empiezan de cero.', 'Anything left empty in one language is shown in the other. If you change the correct answer or the number of options, the counts start again from zero.')}</p>
    </div><section class="adm-learn-preview practica" aria-label="${tr('Vista previa', 'Preview')}"><h3>${tr('Así se verá', 'How it will look')}</h3>
        <div class="adm-learn-views" role="group" aria-label="${tr('Qué mostrar', 'What to show')}"><button class="adm-btn ghost sm" type="button" data-when="before" aria-pressed="true">${tr('Antes de responder', 'Before answering')}</button><button class="adm-btn ghost sm" type="button" data-when="after" aria-pressed="false">${tr('Después', 'After')}</button></div>
        <div data-preview></div></section></div>
    ${formFoot(tr('Guardar', 'Save'))}</form>`;

// La misma ficha del campus, en el idioma del panel. No se puede tocar: es solo para mirar.
export const questionPreview = (question, after, { number, total }) => {
    const text = (es, en) => (lang() === 'en' ? en || es : es || en) ?? '';
    const options = question.options.map((option, index) => text(option.es, option.en) || tr(`Opción ${index + 1}`, `Option ${index + 1}`));
    const seconds = question.at_s;
    return `<div inert>${practiceCard({
        number, total, kind: question.kind, prompt: text(question.prompt_es, question.prompt_en) || tr('Aquí va la pregunta', 'Your question goes here'), options,
        reply: after ? { right: true, correct: question.answer, answer: text(question.answer_es, question.answer_en), why: text(question.why_es, question.why_en) } : null,
        margin: after && Number.isInteger(seconds) && seconds >= 0 ? `<span class="ficha-link">${tr('Ver el minuto', 'See minute')} ${time(seconds)}</span>` : after ? '' : `<p>${tr('Aquí se lee la explicación al responder.', 'The explanation appears here after answering.')}</p>`
    }, { tr, esc })}</div>`;
};
