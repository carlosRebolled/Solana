// Idioma del video, subtítulos y práctica de cada clase, para el aula y la ficha del curso. Con servidor, el catálogo dice qué
// hay y el contenido se pide con el permiso de la clase; en la demostración todo sale de demo-learning.js.
import { backend } from './data.js';
import { api } from './backend.js';
import { tr, lang } from './ui.js';
import { parseCaptions } from './webvtt.js';
import { answerDemo, demoCaption, demoCaptions, demoPractice } from './demo-learning.js';

const demoId = (course, index) => `${course.id}-${index + 1}`;
const url = (course, index) => `./api/courses/${encodeURIComponent(course.id)}/lessons/${index + 1}`;

// Los videos que vinieron con el sitio son de muestra: texto en español en pantalla, sin voz. Los que sube el equipo, no.
export const isSampleVideo = (course, index) => !backend || Boolean(course.sampleVideos?.[index]);
export const videoLanguage = (course, index) => (isSampleVideo(course, index) ? 'es' : course.videoLanguages?.[index] ?? null);
export const captionLanguages = (course, index) => (backend ? course.captions?.[index] ?? [] : demoCaptions(demoId(course, index)).map((caption) => caption.language));
export const practiceCount = (course, index) => (backend ? course.practice?.[index] ?? 0 : demoPractice(demoId(course, index)).length);

export const languageName = (language) => (language === 'es' ? tr('español', 'Spanish') : tr('inglés', 'English'));
const names = (languages) => new Intl.ListFormat(tr('es', 'en')).format([...languages].sort((a, b) => Number(b === lang()) - Number(a === lang())).map(languageName)); // primero el de la página

// Lo que se dice debajo del video. Vacío si no hay nada que decir: el equipo no indicó el idioma ni agregó subtítulos.
export function videoLine(course, index) {
    const languages = captionLanguages(course, index);
    const sample = isSampleVideo(course, index);
    const language = videoLanguage(course, index);
    return [
        sample ? tr('', 'Sample video in Spanish. The lesson text is available in English.') : language ? tr(`Video en ${languageName(language)}.`, `Video in ${languageName(language)}.`) : '',
        languages.length ? tr(`Subtítulos en ${names(languages)}.`, `Subtitles in ${names(languages)}.`) : ''
    ].filter(Boolean).join(' ');
}

// La línea del idioma en la ficha del curso: solo promete lo que de verdad tienen sus clases.
export function courseVideoLine(course) {
    const lessons = course.lessons.map((_, index) => index);
    if (course.sample && lessons.every((index) => isSampleVideo(course, index))) return tr('Clases en español con textos de apoyo en español e inglés', 'Lessons in Spanish with support text in Spanish and English');
    const spoken = lessons.map((index) => (isSampleVideo(course, index) ? null : videoLanguage(course, index)));
    if (!lessons.length || spoken.includes(null)) return tr('Textos de las clases en español e inglés', 'Lesson texts in Spanish and English');
    const captions = ['es', 'en'].filter((language) => lessons.every((index) => captionLanguages(course, index).includes(language)));
    const videos = names(new Set(spoken));
    return captions.length ? tr(`Videos en ${videos}, con subtítulos en ${names(captions)}`, `Videos in ${videos}, with subtitles in ${names(captions)}`) : tr(`Videos en ${videos}`, `Videos in ${videos}`);
}

// ---------- Subtítulos ----------

const loaded = new Map();
// Las líneas de la clase en ese idioma: [{ start, end, text }]. Se piden una vez por página.
export function loadCaptions(course, index, language) {
    if (!backend) return Promise.resolve(parseCaptions(demoCaption(demoId(course, index), language)?.vtt).cues ?? []);
    const path = `${url(course, index)}/captions/${language}`;
    if (!loaded.has(path)) {
        loaded.set(path, fetch(path, { credentials: 'same-origin' }).then(async (response) => {
            if (!response.ok) throw new Error((await response.json().catch(() => null))?.error?.message ?? '');
            return parseCaptions(await response.text()).cues ?? [];
        }));
        loaded.get(path).catch(() => loaded.delete(path));
    }
    return loaded.get(path);
}

// ---------- Práctica ----------

// [{ id, kind, prompt: [es, en], options: [[es, en]…], at }], sin las respuestas.
export const loadPractice = async (course, index) => (backend ? (await api('GET', `${url(course, index)}/questions`)).questions : demoPractice(demoId(course, index)));

// `input`: { choice } en una de opciones; { reveal: true } y después { right } en una abierta.
export async function answerPractice(course, index, id, input, before) {
    if (backend) return api('POST', `./api/lesson-questions/${encodeURIComponent(id)}/answer`, input);
    return answerDemo(id, input, before, { course: course.id, lesson: index });
}
