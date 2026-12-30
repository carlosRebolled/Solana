// Lo que pasa al terminar: la encuesta de un curso y la evaluación final de una ruta. Lo usan el servidor, el campus y el panel.
export const QUESTIONS = [
    ['clarity', '¿Qué tan claras fueron las clases?', 'How clear were the lessons?'],
    ['useful', '¿Te sirve para lo que haces?', 'Is it useful for what you do?'],
    ['recommend', '¿Lo recomendarías?', 'Would you recommend it?']
];
export const COMMENT_MAX = 1000;
// Nota mínima de una evaluación final que no tiene la suya.
export const FINAL_PASS = 70;

/** { clarity, useful, recommend, comment } o el nombre de la pregunta que falta en `missing`. */
export function surveyInput(body) {
    const answers = Object.fromEntries(QUESTIONS.map(([key]) => [key, Number(body?.[key])]));
    const missing = QUESTIONS.map(([key]) => key).find((key) => ![1, 2, 3, 4, 5].includes(answers[key]));
    return missing ? { missing } : { ...answers, comment: String(body.comment ?? '').replace(/\r\n?/g, '\n').trim().slice(0, COMMENT_MAX) };
}

/** Promedios por curso, con un decimal, de más a menos respuestas. */
export function summarize(rows) {
    const courses = new Map();
    for (const row of rows) courses.set(row.course_id, [...(courses.get(row.course_id) ?? []), row]);
    return [...courses.values()].map((own) => ({
        course_id: own[0].course_id, course_title: own[0].course_title, course_title_en: own[0].course_title_en, total: own.length,
        ...Object.fromEntries(QUESTIONS.map(([key]) => [key, Math.round((own.reduce((sum, row) => sum + row[key], 0) / own.length) * 10) / 10]))
    })).sort((a, b) => b.total - a.total);
}
