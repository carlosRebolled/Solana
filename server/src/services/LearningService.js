// Subtítulos y práctica de cada clase: lo que edita el equipo y lo que pide quien estudia.
import { conflict, notFound, stale } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { takeAttempt } from '../lib/auth.js';
import { alreadySaved } from '../lib/validate.js';
import { isStaff } from '../policies/StaffPolicy.js';
import { Lesson } from '../models/Lesson.js';
import { LessonCaption } from '../models/LessonCaption.js';
import { LessonQuestion, PRACTICE_STATE } from '../models/LessonQuestion.js';
import { UserState } from '../models/Account.js';
import { answerChanged, remembered, solution, PRACTICE_LIMITS } from '../../../site/js/practice-rules.js';

async function lessonOrFail(env, id) {
    const lesson = await Lesson.find(env.DB, id);
    if (!lesson) throw notFound('Clase no encontrada.');
    return lesson;
}

// ---------- Subtítulos ----------

export async function captionText(env, lessonId, language) {
    await lessonOrFail(env, lessonId);
    const caption = await LessonCaption.find(env.DB, lessonId, language);
    if (!caption) throw notFound('Esta clase no tiene subtítulos en ese idioma.');
    return caption;
}

export async function saveCaptions(env, lessonId, language, data, version) {
    const lesson = await lessonOrFail(env, lessonId);
    const updated_at = await LessonCaption.save(env.DB, lessonId, language, data, version);
    if (updated_at) return { lesson, caption: { language, lines: data.lines, ends_at: data.ends_at, updated_at } };
    // Ya estaba guardado lo mismo: se cortó la conexión y se intentó otra vez.
    const now = await LessonCaption.find(env.DB, lessonId, language);
    if (!now || now.vtt !== data.vtt) throw stale();
    return { lesson, caption: { language, lines: now.lines, ends_at: now.ends_at, updated_at: now.updated_at } };
}

export async function removeCaptions(env, lessonId, language) {
    const lesson = await lessonOrFail(env, lessonId);
    if (!(await LessonCaption.remove(env.DB, lessonId, language))) throw notFound('Esta clase no tiene subtítulos en ese idioma.');
    return lesson;
}

// ---------- Preguntas, desde el panel ----------

export async function lessonQuestions(env, lessonId) {
    await lessonOrFail(env, lessonId);
    return LessonQuestion.forLesson(env.DB, lessonId);
}

export async function createQuestion(env, lessonId, data) {
    const lesson = await lessonOrFail(env, lessonId);
    const id = newId();
    if (!(await LessonQuestion.create(env.DB, id, lessonId, data))) throw conflict(`Cada clase admite hasta ${PRACTICE_LIMITS.questions} preguntas. Quita una antes de agregar otra.`);
    return { lesson, question: await LessonQuestion.find(env.DB, id) };
}

export async function updateQuestion(env, id, data, version) {
    const before = await LessonQuestion.find(env.DB, id);
    if (!before) throw notFound('Pregunta no encontrada.');
    if (!(await LessonQuestion.update(env.DB, id, data, version, answerChanged(before, data)))) {
        const now = await LessonQuestion.find(env.DB, id);
        if (!now) throw notFound('Pregunta no encontrada.');
        if (!alreadySaved({ ...now, options: JSON.stringify(now.options) }, { ...data, options: JSON.stringify(data.options) })) throw stale();
    }
    return LessonQuestion.find(env.DB, id);
}

export async function removeQuestion(env, id) {
    const question = await LessonQuestion.find(env.DB, id);
    if (!question) throw notFound('Pregunta no encontrada.');
    await LessonQuestion.remove(env.DB, id);
    return question;
}

// ---------- Preguntas, desde el campus ----------

// Revisa la respuesta y la anota en el campus de la persona. Lo que contesta el equipo al probar no entra en las cuentas.
// Límite amplio por cuenta: cada respuesta escribe en la base.
export async function answerQuestion(env, user, question, { right }) {
    await takeAttempt(env, { [`practice:${user.id}`]: 300 });
    if (right === null) return solution(question);
    let saved = null;
    try { saved = JSON.parse(await UserState.find(env.DB, user.id, PRACTICE_STATE)); } catch { /* dañado: se empieza de nuevo */ }
    const entry = remembered(saved?.[question.id], { course: question.course_id, lesson: question.lesson_position - 1, right });
    if (!isStaff(user)) await LessonQuestion.record(env.DB, user.id, question.id, entry);
    return { right, ...solution(question), entry };
}
