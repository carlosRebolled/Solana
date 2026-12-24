// La clase como la verá el estudiante: el mismo contenido y el mismo orden que el aula, con los colores del panel.
import { esc, duration, fileSize, plural } from '../core/format.js';
import { icon } from '../core/icons.js';
import { tr } from '../core/language.js';
import { lessonExercise, lessonSteps } from '../../js/lesson-steps.js';
import { languageName } from './learning.js';

const OTHER = { es: 'en', en: 'es' };
// Un texto que falta en un idioma se lee en el otro.
const textIn = (lesson, name, language) => String(lesson[`${name}_${language}`] || lesson[`${name}_${OTHER[language]}`] || '').trim();

// Lo que lee el estudiante, en el idioma que se mira: por eso `tr` llega de afuera y no es el del panel.
function studentView(lesson, { language, place, course, video }, tr) {
    const files = lesson.files ?? [];
    const spoken = { es: tr('Video en español.', 'Video in Spanish.'), en: tr('Video en inglés.', 'Video in English.') }[lesson.video_language] ?? '';
    const captions = (lesson.captions ?? []).map((caption) => (caption.language === 'es' ? tr('español', 'Spanish') : tr('inglés', 'English')));
    const line = [spoken, captions.length ? tr(`Subtítulos en ${captions.join(' y ')}.`, `Subtitles in ${captions.join(' and ')}.`) : ''].filter(Boolean).join(' ');
    const summary = textIn(lesson, 'summary', language);
    return `<article class="see-lesson" lang="${language}">
        ${video ? `<video controls preload="none" playsinline src="${esc(video.url)}"${video.poster ? ` poster="${esc(video.poster)}"` : ''}></video>` : `<div class="see-novideo">${icon('cursos')}<span>${lesson.video_key ? tr('Aquí sale el video de la clase.', 'The lesson’s video goes here.') : tr('Esta clase todavía no tiene video.', 'This lesson doesn’t have a video yet.')}</span></div>`}
        <p class="see-place">${[course && esc(textIn(course, 'title', language)), place && tr(`Clase ${place.number} de ${place.total}`, `Lesson ${place.number} of ${place.total}`), lesson.video_key && lesson.duration_s ? duration(lesson.duration_s) : ''].filter(Boolean).join(' · ')}</p>
        <h3>${esc(textIn(lesson, 'title', language) || tr('Título de la clase', 'Lesson title'))}</h3>${line ? `<p class="adm-muted adm-small">${line}</p>` : ''}
        ${summary ? `<p class="see-lead">${esc(summary)}</p>` : ''}
        <h4>${tr('Para practicar', 'To practice')}</h4><ol>${lessonSteps(textIn(lesson, 'guide', language), tr).map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
        <h4>${tr('En tu cuaderno de campo', 'In your field notebook')}</h4><p>${esc(lessonExercise(textIn(lesson, 'exercise', language), tr)).replaceAll('\n', '<br>')}</p>
        ${files.length ? `<h4>${tr('Archivos de la clase', 'Lesson files')}</h4><ul class="see-files">${files.map((file) => `<li>${icon('blog')}<span>${esc(file.name)}</span> <span class="adm-muted adm-small">${fileSize(file.size)}</span></li>`).join('')}</ul>` : ''}
        ${lesson.questions ? `<p class="adm-muted adm-small">${tr(`En la pestaña «Práctica»: ${plural(lesson.questions, 'pregunta', 'preguntas')}.`, `In the “Practice” tab: ${plural(lesson.questions, 'question', 'questions')}.`)}</p>` : ''}
        </article>`;
}

// `lesson`: lo guardado con lo que se está escribiendo encima. `language`: en qué idioma se mira. `place`: { number, total }.
// `video`: { url, poster } si se puede ver; sin video lo dice, como el aula.
export function lessonPreview(lesson, { language = 'en', place = null, course = null, video = null } = {}) {
    const written = (name, key) => String(lesson[`${name}_${key}`] ?? '').trim();
    const borrowed = [['title', tr('el título', 'the title')], ['summary', tr('la descripción', 'the description')], ['guide', tr('la guía', 'the guide')]].filter(([name]) => !written(name, language) && written(name, OTHER[language])).map(([, text]) => text);
    return `<div class="see-bar"><span class="adm-label">${tr('Lo que verá el estudiante', 'What they’ll see')}</span><span class="see-langs" role="group" aria-label="${tr('Idioma de la vista previa', 'Preview language')}">${['en', 'es'].map((key) => `<button type="button" data-see-lang="${key}" aria-pressed="${key === language}">${languageName(key)}</button>`).join('')}</span></div>
        ${studentView(lesson, { language, place, course, video }, (es, en) => (language === 'es' ? es : en))}
        ${borrowed.length ? `<p class="adm-note see-note">${tr('Falta escribir en este idioma', 'Not written in this language yet')}: ${borrowed.join(', ')}. ${tr('Se ve lo del otro idioma.', 'The other language is shown.')}</p>` : ''}
        <p class="adm-muted adm-small">${tr('Es el mismo contenido y el mismo orden que en el campus, con los colores del panel.', 'It’s the same content in the same order as the campus, with this panel’s colors.')}</p>`;
}

// «Verla como estudiante»: una clase tras otra, para revisar el curso entero sin salir de la ventana.
export const lessonViewer = (index, total) => `<div class="adm-dialog-body see-viewer"><h2>${tr('Como la verá el estudiante', 'As a student will see it')}</h2><div data-see></div>
    <div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-see-step="-1" ${index === 0 ? 'disabled' : ''}>← ${tr('Anterior', 'Previous')}</button><button class="adm-btn ghost" type="button" data-see-step="1" ${index === total - 1 ? 'disabled' : ''}>${tr('Siguiente', 'Next')} →</button><span class="see-gap"></span><button class="adm-btn ghost" type="button" data-see-edit>${tr('Editar la clase', 'Edit the lesson')}</button><button class="adm-btn" type="button" data-close>${tr('Cerrar', 'Close')}</button></div></div>`;
