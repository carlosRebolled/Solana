// Subtítulos y preguntas de práctica de una clase, desde el panel. Los manejan la administración y la colaboración.
import { json, notFound, readJson } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { version } from '../../lib/validate.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { Lesson } from '../../models/Lesson.js';
import { LessonQuestion } from '../../models/LessonQuestion.js';
import * as learning from '../../services/LearningService.js';
import { captionLanguage, captionRequest, questionOrderRequest, questionRequest, MAX_CAPTIONS_BODY } from '../../requests/learning.js';

export async function showCaptions(request, env, { id, language }) {
    await authorize(env, request, 'catalog');
    return json({ caption: await learning.captionText(env, id, captionLanguage(language)) });
}

export async function saveCaptions(request, env, { id, language }) {
    const user = await authorize(env, request, 'catalog');
    const body = await readJson(request, MAX_CAPTIONS_BODY);
    const { lesson, caption } = await learning.saveCaptions(env, id, captionLanguage(language), captionRequest(body), version(body.updated_at));
    await audit(env, request, user, 'lesson.captions', lesson.course_id, { lesson: id, title: lesson.title_es, language, lines: caption.lines });
    return json({ caption });
}

export async function removeCaptions(request, env, { id, language }) {
    const user = await authorize(env, request, 'catalog');
    const lesson = await learning.removeCaptions(env, id, captionLanguage(language));
    await audit(env, request, user, 'lesson.captions.remove', lesson.course_id, { lesson: id, title: lesson.title_es, language });
    return json({ ok: true });
}

export async function questions(request, env, { id }) {
    await authorize(env, request, 'catalog');
    return json({ questions: await learning.lessonQuestions(env, id) });
}

export async function storeQuestion(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const { lesson, question } = await learning.createQuestion(env, id, questionRequest(await readJson(request)));
    await audit(env, request, user, 'lesson.question.create', lesson.course_id, { lesson: id, title: question.prompt_es || question.prompt_en });
    return json({ question }, { status: 201 });
}

export async function updateQuestion(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const body = await readJson(request);
    const question = await learning.updateQuestion(env, id, questionRequest(body), version(body.updated_at));
    await audit(env, request, user, 'lesson.question.update', question.course_id, { lesson: question.lesson_id, title: question.prompt_es || question.prompt_en });
    return json({ question });
}

export async function destroyQuestion(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const question = await learning.removeQuestion(env, id);
    await audit(env, request, user, 'lesson.question.delete', question.course_id, { lesson: question.lesson_id, title: question.prompt_es || question.prompt_en });
    return json({ ok: true });
}

export async function reorderQuestions(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    const lesson = await Lesson.find(env.DB, id);
    if (!lesson) throw notFound('Clase no encontrada.');
    const ids = questionOrderRequest(await readJson(request), (await LessonQuestion.forLesson(env.DB, id)).map((question) => question.id));
    await LessonQuestion.reorder(env.DB, id, ids);
    await audit(env, request, user, 'lesson.question.reorder', lesson.course_id, { lesson: id, title: lesson.title_es });
    return json({ ok: true });
}
