// Certificados → «Rutas» y «Cuéntanos cómo te fue»: la evaluación final de cada ruta, su constancia de competencias y la encuesta de
// los cursos terminados. Con servidor los datos vienen de la cuenta; en la demostración se arman con lo de este navegador.
import { backend, api } from './backend.js';
import { paths, findCourse } from './data.js';
import { COMMENT_MAX, FINAL_PASS, QUESTIONS } from './completion-rules.js';
import { skillLines } from './course-quality.js';
import { demoFolio, verifyUrl } from './certificates.js';
import { courseTitle, titleOf, work } from './coursework.js';
import { working } from './feel.js';
import { tr, t, esc } from './ui.js';

const DEMO = 'solara-demo-surveys';
let data = null; // { paths, records, surveys }
let failed = false;
let typed = {}; // lo marcado y escrito sin enviar: la sección se vuelve a dibujar cuando llegan los certificados
let editing = ''; // el curso cuya encuesta está abierta
let shownItems = [];
let toast = () => {};

export const demoSurveyRows = () => { try { return JSON.parse(localStorage.getItem(DEMO)) ?? []; } catch { return []; } };

function demoData(items) {
    const rows = paths.filter((path) => path.final).map((path) => {
        const task = work.list.find((item) => item.id === path.final);
        const courses = path.courses.map((id) => ({ id, title_es: findCourse(id)?.title ?? id, title_en: courseTitle(id), done: items.some((item) => item.id === id && item.status === 'done') }));
        return { id: path.id, title_es: path.title[0], title_en: path.title[1], courses, final_id: path.final, evaluation_es: task?.titleEs ?? '', evaluation_en: task?.titleEn ?? '', pass: task?.passGrade ?? FINAL_PASS, grade: task?.grade ?? null };
    });
    const records = rows.filter((row) => row.courses.every((course) => course.done) && row.grade !== null && row.grade >= row.pass).map((row) => ({
        folio: demoFolio('ruta'), path: row.id, titleEs: row.title_es, titleEn: row.title_en, issuedAt: new Date().toISOString(), grade: row.grade, demo: true, revoked: false,
        courses: row.courses.map((course) => { const skills = findCourse(course.id)?.skills ?? ['', '']; return { ...course, skills_es: skills[0], skills_en: skills[1] }; })
    }));
    return { paths: rows, records, surveys: demoSurveyRows().map((row) => ({ ...row, course: row.course_id })) };
}

const words = (row, name) => tr(row[`${name}_es`] || row[`${name}_en`], row[`${name}_en`] || row[`${name}_es`]);

function pathCard(path, record) {
    const passed = path.grade !== null && path.grade >= path.pass;
    const step = (done, text) => `<li data-done="${done}"><span class="ruta-mark" aria-hidden="true"></span><span>${text}${done ? `<span class="sr-only"> · ${tr('listo', 'done')}</span>` : ''}</span></li>`;
    const skills = record ? record.courses.flatMap((course) => skillLines(words(course, 'skills'))) : [];
    return `<li class="campus-sub-box ruta-card"><h3>${esc(words(path, 'title'))}</h3>
        <ol class="ruta-steps">${path.courses.map((course) => step(course.done, `<a href="#course/${encodeURIComponent(course.id)}">${esc(words(course, 'title'))}</a>`)).join('')}
            ${step(passed, `<a href="#assignment/${encodeURIComponent(path.final_id)}">${tr('Evaluación final', 'Final assessment')}: ${esc(words(path, 'evaluation'))}</a> <small>${path.grade === null ? tr(`Se aprueba con ${path.pass}`, `Passing grade: ${path.pass}`) : tr(`Nota: ${path.grade}. Se aprueba con ${path.pass}`, `Grade: ${path.grade}. Passing grade: ${path.pass}`)}</small>`)}</ol>
        ${record ? `<div class="ruta-record"><h4>${tr('Constancia de competencias', 'Competency record')}${record.revoked ? ` · ${tr('anulada', 'revoked')}` : ''}</h4>
            ${skills.length ? `<ul>${skills.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
            <p class="muted">${tr('Folio', 'Number')} <strong>${esc(record.folio)}</strong>. ${record.demo ? tr('Es un ejemplo de la demostración: no tiene validez.', 'This is a sample from the demo: it is not valid.') : tr('No es un título oficial ni una acreditación profesional.', 'It is not an official degree or a professional accreditation.')}</p>
            ${record.demo ? '' : `<a class="btn btn-outline btn-small" href="${esc(verifyUrl(record.folio))}" target="_blank" rel="noopener">${tr('Ver y verificar', 'View and verify')}</a>`}</div>` : ''}</li>`;
}

function surveyForm(id, saved) {
    return `<form class="encuesta-form" data-survey="${esc(id)}" novalidate>${QUESTIONS.map(([key, es, en]) => `<fieldset><legend>${tr(es, en)}</legend><div class="encuesta-scale"><span aria-hidden="true">${tr('Poco', 'Not much')}</span>${[1, 2, 3, 4, 5].map((value) => `<label><input type="radio" name="${key}" value="${value}"${saved?.[key] === value ? ' checked' : ''}><span>${value}</span></label>`).join('')}<span aria-hidden="true">${tr('Mucho', 'A lot')}</span></div></fieldset>`).join('')}
        <label class="encuesta-comment"><span>${tr('¿Qué cambiarías? (opcional)', 'What would you change? (optional)')}</span><textarea name="comment" rows="3" maxlength="${COMMENT_MAX}">${esc(saved?.comment ?? '')}</textarea></label>
        <p class="muted">${tr('El equipo ve tus respuestas sin tu nombre.', 'The team sees your answers without your name.')}</p>
        <p class="form-message" role="alert"></p>
        <button class="btn btn-primary btn-small" type="submit">${tr('Enviar', 'Send')}</button></form>`;
}
function surveyRow(item) {
    const saved = data.surveys.find((row) => row.course === item.id);
    const open = editing === item.id;
    return `<li class="campus-sub-box"><div class="encuesta-head"><strong>${esc(item.text.title)}</strong>${open ? '' : saved ? `<span class="muted">${tr('Gracias, ya la contestaste.', 'Thanks, you already answered.')}</span><button class="btn btn-outline btn-small" type="button" data-survey-open="${esc(item.id)}">${tr('Cambiar', 'Change')}</button>` : `<button class="btn btn-primary btn-small" type="button" data-survey-open="${esc(item.id)}">${tr('Contestar', 'Answer')}</button>`}</div>${open ? surveyForm(item.id, { ...saved, ...typed }) : ''}</li>`;
}

function inside(items) {
    if (failed) return '';
    if (!backend) data = demoData(items);
    if (!data?.paths) return ''; // todavía no llega
    const done = items.filter((item) => item.status === 'done');
    return `${data.paths.length ? `<section class="campus-box" aria-labelledby="rutas-title"><div class="campus-section-head is-tight"><h2 id="rutas-title">${tr('Rutas', 'Paths')}</h2></div>
            <p class="muted">${tr('Termina los cursos de una ruta y aprueba su evaluación final para recibir una constancia de competencias.', 'Finish a path’s courses and pass its final assessment to get a competency record.')}</p>
            <ul class="ruta-list">${data.paths.map((path) => pathCard(path, data.records.find((record) => record.path === path.id))).join('')}</ul></section>` : ''}
        ${done.length ? `<section class="campus-box" aria-labelledby="encuesta-title"><div class="campus-section-head is-tight"><h2 id="encuesta-title">${tr('Cuéntanos cómo te fue', 'Tell us how it went')}</h2></div>
            <p class="muted">${tr('Tres preguntas por curso terminado. Nos ayudan a mejorarlo.', 'Three questions for each finished course. They help us improve it.')}</p>
            <ul class="encuesta-list">${done.map(surveyRow).join('')}</ul></section>` : ''}`;
}

/** El bloque para la vista de Certificados. `items`: los cursos de la persona. */
export function completionBlock(items) {
    shownItems = items;
    return `<div id="completion">${inside(items)}</div>`;
}
const draw = () => { const box = document.getElementById('completion'); if (box) box.innerHTML = inside(shownItems); };

/** Pide los datos al abrir la sección. Si falla, el resto de Certificados sigue igual. */
export async function loadCompletion(show = toast) {
    toast = show;
    if (!backend) return draw();
    try { data = await api('GET', '/api/me/completion'); failed = !data?.paths; } catch { failed = !data; }
    // Lo que se está escribiendo no se pierde.
    if (!editing) draw();
}

document.addEventListener('click', ({ target }) => {
    const button = target.closest?.('[data-survey-open]');
    if (!button) return;
    editing = button.dataset.surveyOpen;
    typed = {};
    draw();
    document.querySelector('#completion .encuesta-form input')?.focus();
});
document.addEventListener('input', ({ target }) => {
    if (target.closest?.('.encuesta-form')) typed[target.name] = target.type === 'radio' ? Number(target.value) : target.value;
});
document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (!form.matches?.('.encuesta-form')) return;
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const answers = { ...Object.fromEntries(QUESTIONS.map(([key]) => [key, Number(values[key])])), comment: values.comment.trim() };
    const missing = QUESTIONS.find(([key]) => !answers[key]);
    const message = form.querySelector('.form-message');
    if (missing) { message.textContent = tr('Contesta las tres preguntas, del 1 al 5.', 'Answer the three questions, from 1 to 5.'); return form.querySelector(`[name="${missing[0]}"]`).focus(); }
    const course = form.dataset.survey;
    const finish = working(form.querySelector('[type="submit"]'), () => tr('Enviando…', 'Sending…'));
    try {
        if (backend) await api('PUT', `/api/me/surveys/${encodeURIComponent(course)}`, answers);
        else localStorage.setItem(DEMO, JSON.stringify([...demoSurveyRows().filter((row) => row.course_id !== course), { course_id: course, ...answers, day: new Date().toISOString().slice(0, 10) }]));
        if (backend) data.surveys = [...data.surveys.filter((row) => row.course !== course), { course, ...answers }];
        editing = '';
        draw();
        toast(tr('Gracias por contestar.', 'Thanks for answering.'), { tone: 'done' });
        document.querySelector(`#completion [data-survey-open="${CSS.escape(course)}"]`)?.focus();
    } catch (error) { message.textContent = error.message || tr('No se pudo enviar. Vuelve a intentarlo.', 'It couldn’t be sent. Please try again.'); } finally { finish(); }
    return undefined;
});
