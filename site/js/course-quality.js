// Revisión de un curso antes de publicarlo: qué está listo y qué falta. La usan la ficha del curso y el aviso al publicar.
// Solo avisa: publicar con algo pendiente lo decide una persona.
export const QUALITY = {
    description: ['Descripción en los dos idiomas', 'Description in both languages', 'textos'],
    skills: ['Competencias en los dos idiomas', 'Competencies in both languages', 'textos'],
    lessons: ['Al menos una clase publicada', 'At least one published lesson', 'clases'],
    videos: ['Video en todas las clases', 'Video in every lesson', 'clases'],
    captions: ['Subtítulos en todos los videos', 'Captions on every video', 'clases'],
    practice: ['Práctica en todas las clases', 'Practice in every lesson', 'clases'],
    english: ['Clases traducidas al inglés', 'Lessons translated into English', 'clases']
};
const filled = (value) => Boolean(String(value ?? '').trim());
export const skillLines = (value) => String(value ?? '').split('\n').map((line) => line.trim()).filter(Boolean);

// `lessons`: con video_key, captions (lista), questions (cuántas) y sus textos. Las que están en borrador no cuentan.
// Devuelve [{ key, part, name: [es, en], done, count }]; `count`: a cuántas clases les falta.
export function qualityOf(course, lessons) {
    const open = lessons.filter((lesson) => lesson.status !== 'draft');
    const lacking = {
        videos: open.filter((lesson) => !lesson.video_key).length,
        captions: open.filter((lesson) => !lesson.captions?.length).length,
        practice: open.filter((lesson) => !lesson.questions && !filled(lesson.exercise_es) && !filled(lesson.exercise_en)).length,
        english: open.filter((lesson) => !filled(lesson.title_en) || lesson.title_en === lesson.title_es || (filled(lesson.summary_es) && !filled(lesson.summary_en))).length
    };
    return Object.entries(QUALITY).map(([key, [es, en, part]]) => {
        const count = lacking[key] ?? 0;
        const done = key === 'description' || key === 'skills' ? filled(course[`${key}_es`]) && filled(course[`${key}_en`]) : Boolean(open.length) && !count;
        return { key, part, name: [es, en], done, count };
    });
}
