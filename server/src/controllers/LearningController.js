// Subtítulos y práctica de una clase, del lado de quien estudia. Se entregan con el mismo permiso que el video
// (policies/LessonPolicy.js) y nunca se guardan en una caché compartida.
import { HttpError, forbidden, json, notFound, readJson, securityHeaders } from '../lib/http.js';
import { currentUser, requireUser } from '../lib/auth.js';
import { lessonAccess } from '../policies/LessonPolicy.js';
import { LessonCaption } from '../models/LessonCaption.js';
import { LessonQuestion } from '../models/LessonQuestion.js';
import { answerRequest, captionLanguage } from '../requests/learning.js';
import { answerQuestion } from '../services/LearningService.js';
import { publicQuestion } from '../../../site/js/practice-rules.js';

const DENIED = { payment: 'Compra el curso para ver esta clase.' };

async function openLesson(env, user, courseId, position) {
    const number = /^\d{1,3}$/.test(String(position)) ? Number(position) : 0;
    const { lesson, allowed, reason } = await lessonAccess(env, user, courseId, number);
    if (!lesson) throw notFound('Clase no encontrada.');
    if (allowed) return lesson;
    if (reason === 'login') throw new HttpError(401, 'login', 'Inicia sesión para ver esta clase.');
    throw Object.assign(forbidden(DENIED[reason] ?? 'Clase no disponible.'), { code: reason });
}

export async function captions(request, env, { id, position, language }) {
    const lesson = await openLesson(env, await currentUser(env, request), id, position);
    const caption = await LessonCaption.find(env.DB, lesson.id, captionLanguage(language));
    if (!caption) throw notFound('Esta clase no tiene subtítulos en ese idioma.');
    const headers = securityHeaders(new Headers({ 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, no-store' }));
    return new Response(caption.vtt, { headers });
}

// Sin la respuesta correcta: llega al contestar.
export async function questions(request, env, { id, position }) {
    const lesson = await openLesson(env, await currentUser(env, request), id, position);
    return json({ questions: (await LessonQuestion.forLesson(env.DB, lesson.id)).map(publicQuestion) });
}

export async function answer(request, env, { id }) {
    const user = await requireUser(env, request);
    const question = await LessonQuestion.find(env.DB, id);
    if (!question) throw notFound('Pregunta no encontrada.');
    await openLesson(env, user, question.course_id, question.lesson_position);
    return json(await answerQuestion(env, user, question, answerRequest(await readJson(request), question)));
}
