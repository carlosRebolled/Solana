// Controlador de los subtítulos y las preguntas de práctica, dentro de la ventana de una clase. Cada cosa se escribe en su
// propia ventana, encima de la de la clase, y se guarda al momento: lo que esté a medias en la clase no se pierde.
import { sessionEnded } from '../core/events.js';
import { atWork, confirmAction, sheet } from '../core/ui.js';
import { tr, inLang } from '../core/language.js';
import { inEnglish } from '../../js/server-messages.js';
import { CAPTION_LIMITS, TOO_BIG, parseCaptions } from '../../js/webvtt.js';
import { Learning } from '../models/learning.js';
import { answerFields, blankQuestion, captionsBlock, captionsForm, captionsPreview, languageName, questionForm, questionPreview, questionsBlock } from '../views/learning.js';

// «2:14», «1:02:14» o «134» en segundos; vacío = null; otra cosa, -1 para que la rechacen las reglas.
export function readMinute(text) {
    const value = String(text ?? '').trim();
    if (!value) return null;
    if (!/^\d{1,5}$|^\d{1,3}:[0-5]\d$|^\d{1,2}:[0-5]\d:[0-5]\d$/.test(value)) return -1;
    return value.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

// Un archivo guardado por un programa antiguo de Windows no viene en UTF-8: sin esto saldría «clase bÃ¡sica».
async function readFile(file) {
    const bytes = await file.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

// Lo escrito en la ventana de una pregunta, como lo espera el servidor.
export function questionOf(data) {
    const options = [];
    for (let index = 0; `option_${index}_en` in data; index += 1) options.push({ en: data[`option_${index}_en`], es: data[`option_${index}_es`] });
    return { kind: data.kind, prompt_en: data.prompt_en, prompt_es: data.prompt_es, options, answer: data.answer === undefined ? null : Number(data.answer), answer_en: data.answer_en ?? '', answer_es: data.answer_es ?? '', why_en: data.why_en, why_es: data.why_es, at_s: readMinute(data.at_s) };
}

// La ventana empieza con tres opciones: las que quedaron vacías no cuentan, mientras queden dos.
export function withoutBlanks(question) {
    if (question.kind !== 'choice') return question;
    const kept = question.options.map((option, index) => ({ option, index })).filter(({ option, index }) => option.en.trim() || option.es.trim() || index === question.answer);
    if (kept.length < 2 || kept.length === question.options.length) return question;
    const answer = kept.findIndex(({ index }) => index === question.answer);
    return { ...question, options: kept.map(({ option }) => option), answer: answer < 0 ? null : answer };
}

// `changed`: la ficha del curso, detrás, se vuelve a pedir.
export function bindLearning(box, lesson, changed) {
    const captionsArea = box.querySelector('[data-learn="captions"]');
    const questionsArea = box.querySelector('[data-learn="questions"]');
    let list = null;

    const drawCaptions = (note, goal = '[data-captions]') => { captionsArea.innerHTML = captionsBlock(lesson, note); if (note) captionsArea.querySelector(goal)?.focus(); };
    const drawQuestions = (note, goal = '[data-new-question]') => { questionsArea.innerHTML = questionsBlock(list, note); if (note) (questionsArea.querySelector(goal) ?? questionsArea.querySelector('button:not([disabled])'))?.focus(); };
    const failed = (error, draw) => (error?.status === 401 ? sessionEnded() : draw(error?.message ?? tr('No se pudo completar.', 'It could not be completed.')));
    const loadQuestions = async (note, goal) => {
        try { list = await Learning.questions(lesson.id); lesson.questions = list.length; drawQuestions(note, goal); } catch (error) { failed(error, (message) => { questionsArea.querySelector('[data-learn-status]').textContent = message; }); }
    };

    // ---------- Subtítulos ----------

    function openCaptions(language, caption) {
        const view = sheet(captionsForm(lesson, language, caption?.vtt ?? ''), {
            wide: true,
            onSubmit: async ({ text }) => {
                const saved = await Learning.saveCaptions(lesson.id, language, { text, updated_at: caption?.updated_at });
                lesson.captions = [...(lesson.captions ?? []).filter((item) => item.language !== language), saved];
                changed();
            },
            onSaved: () => drawCaptions(tr(`Subtítulos en ${languageName(language).toLowerCase()} guardados.`, `${languageName(language)} subtitles saved.`), `[data-cc="${language}"] [data-captions]`)
        });
        const input = view.querySelector('[name="text"]');
        const show = ({ cues, problem }) => { view.querySelector('[data-preview]').innerHTML = captionsPreview({ cues, problem: problem && tr(problem, inEnglish(problem)) }, problem || input.value.trim(), lesson.duration_s); };
        const paint = () => show(input.value.trim() ? parseCaptions(input.value) : {});
        let wait = 0;
        input.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(paint, 200); });
        view.querySelector('[data-captions-file]').addEventListener('change', async (event) => {
            const [file] = event.target.files;
            if (!file) return;
            event.target.value = '';
            // Uno enorme no es de subtítulos: no se intenta leer.
            if (file.size > CAPTION_LIMITS.size * 2) return show({ problem: TOO_BIG });
            input.value = await readFile(file);
            paint();
        });
        paint();
    }

    captionsArea.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        const { cc: language } = button.closest('[data-cc]').dataset;
        const now = (lesson.captions ?? []).find((item) => item.language === language);
        const name = languageName(language);
        try {
            if (button.matches('[data-captions]')) {
                const ready = atWork(button);
                const caption = await (now ? Learning.captions(lesson.id, language) : Promise.resolve(null)).finally(ready);
                if (box.contains(button)) openCaptions(language, caption);
            }
            if (button.matches('[data-uncaption]')) {
                if (!(await confirmAction(tr(`La clase se queda sin subtítulos ni transcripción en ${name.toLowerCase()}. No se puede deshacer.`, `The lesson will have no ${name} subtitles or transcript. This can’t be undone.`), { title: tr(`¿Quitar los subtítulos en ${name.toLowerCase()}?`, `Remove the ${name} subtitles?`), label: tr('Quitar', 'Remove') }))) return;
                await Learning.removeCaptions(lesson.id, language).finally(atWork(button));
                lesson.captions = lesson.captions.filter((item) => item.language !== language);
                drawCaptions(tr('Subtítulos quitados.', 'Subtitles removed.'), `[data-cc="${language}"] [data-captions]`);
                changed();
            }
        } catch (error) { failed(error, (message) => drawCaptions(message, `[data-cc="${language}"] [data-captions]`)); }
    });

    // ---------- Preguntas ----------

    function openQuestion(before) {
        let question = structuredClone(before ?? blankQuestion());
        let after = false;
        const view = sheet(questionForm(question, !before), {
            wide: true,
            onSubmit: async (data) => {
                const next = withoutBlanks(questionOf(data));
                question = before ? await Learning.updateQuestion(before.id, { ...next, updated_at: before.updated_at }) : await Learning.createQuestion(lesson.id, next);
                changed();
            },
            onSaved: () => loadQuestions(tr('Pregunta guardada.', 'Question saved.'), `[data-question="${CSS.escape(question.id)}"] [data-edit-question]`)
        });
        const form = view.querySelector('form');
        const read = () => { question = { ...question, ...questionOf(Object.fromEntries(new FormData(form))) }; };
        const place = before ? { number: list.indexOf(before) + 1, total: list.length } : { number: list.length + 1, total: list.length + 1 };
        const paint = () => {
            view.querySelector('[data-preview]').innerHTML = questionPreview(question, after, place);
            for (const button of view.querySelectorAll('[data-when]')) button.setAttribute('aria-pressed', String((button.dataset.when === 'after') === after));
        };
        const redrawAnswers = (goal) => { view.querySelector('[data-answers]').innerHTML = answerFields(question); paint(); if (goal) view.querySelector(goal)?.focus(); };
        form.addEventListener('input', (event) => {
            if (event.target.name === 'kind') return;
            read();
            paint();
        });
        form.addEventListener('change', (event) => {
            if (event.target.name !== 'kind') return;
            // Lo escrito en el otro tipo se conserva por si vuelve a elegirlo.
            const { options, answer } = question;
            const typed = questionOf(Object.fromEntries(new FormData(form)));
            question = { ...question, kind: typed.kind, prompt_en: typed.prompt_en, prompt_es: typed.prompt_es, options: options.length ? options : blankQuestion().options, answer };
            redrawAnswers();
        });
        view.addEventListener('click', (event) => {
            const button = event.target.closest('button');
            if (!button) return;
            if (button.dataset.when) { after = button.dataset.when === 'after'; paint(); }
            if ('addOption' in button.dataset) { read(); question.options.push({ en: '', es: '' }); redrawAnswers(`[name="option_${question.options.length - 1}_en"]`); }
            if (button.dataset.unoption) {
                read();
                const gone = Number(button.dataset.unoption);
                question.options.splice(gone, 1);
                if (question.answer === gone) question.answer = null; else if (question.answer > gone) question.answer -= 1;
                redrawAnswers('[name="option_0_en"]');
            }
        });
        paint();
    }

    questionsArea.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button || !list) return;
        if (button.matches('[data-new-question]')) return openQuestion(null);
        const question = list.find((item) => item.id === button.closest('[data-question]')?.dataset.question);
        if (!question) return;
        if (button.matches('[data-edit-question]')) return openQuestion(question);
        let ready = () => {};
        // Se espera también a la lista nueva: hasta entonces, el botón sigue ocupado.
        try {
            if (button.matches('[data-unquestion]')) {
                if (!(await confirmAction(tr(`Se quitará «${inLang(question, 'prompt')}» con sus cuentas. No se puede deshacer.`, `“${inLang(question, 'prompt')}” will be removed along with its counts. This can’t be undone.`), { title: tr('¿Quitar la pregunta?', 'Remove the question?'), label: tr('Quitar', 'Remove') }))) return;
                ready = atWork(button);
                await Learning.removeQuestion(question.id);
                changed();
                return await loadQuestions(tr('Pregunta quitada.', 'Question removed.'));
            }
            if (button.dataset.shift) {
                const ids = list.map((item) => item.id);
                const from = ids.indexOf(question.id);
                const to = from + Number(button.dataset.shift);
                [ids[from], ids[to]] = [ids[to], ids[from]];
                const others = [...questionsArea.querySelectorAll('[data-shift]:not([disabled])')].filter((other) => other !== button);
                const done = atWork(button);
                for (const other of others) other.disabled = true;
                ready = () => { for (const other of others) other.disabled = false; done(); };
                await Learning.reorderQuestions(lesson.id, ids);
                return await loadQuestions(tr(`Quedó en el lugar ${to + 1}.`, `Now in position ${to + 1}.`), `[data-question="${CSS.escape(question.id)}"] [data-shift="${button.dataset.shift}"]:not([disabled])`);
            }
        } catch (error) {
            if (error?.status === 401) return sessionEnded();
            return await loadQuestions(error?.message ?? tr('No se pudo completar.', 'It could not be completed.'));
        } finally { ready(); }
    });
    loadQuestions();
}
