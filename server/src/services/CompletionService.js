// Al terminar: la constancia de competencias de una ruta y la encuesta de un curso.
import { badRequest, forbidden } from '../lib/http.js';
import { Certificate, newFolio } from '../models/Certificate.js';
import { CourseSurvey } from '../models/CourseSurvey.js';
import { PathRecord } from '../models/PathRecord.js';
import { surveyInput } from '../../../site/js/completion-rules.js';
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';

const complete = (path) => path.courses.length > 0 && path.courses.every((course) => course.done) && path.grade !== null && path.grade >= path.pass;

// Emite las constancias que falten: todos los cursos de la ruta con certificado y la evaluación final aprobada.
export async function issuePathRecords(env, user) {
    const [paths, records] = await Promise.all([PathRecord.progressFor(env.DB, user.id), PathRecord.forUser(env.DB, user.id)]);
    const pending = paths.filter((path) => complete(path) && !records.some((record) => record.path_id === path.id));
    if (!pending.length) return { paths, records };
    const issuedAt = new Date().toISOString();
    await env.DB.batch(pending.flatMap((path) => {
        const row = {
            id: newFolio(), userId: user.id, pathId: path.id, holderName: user.full_name, titleEs: path.title_es, titleEn: path.title_en,
            courses: path.courses.map(({ title_es, title_en, skills_es, skills_en }) => ({ title_es, title_en, skills_es, skills_en })),
            evaluationEs: path.evaluation_es, evaluationEn: path.evaluation_en, grade: path.grade, issuedAt
        };
        return [PathRecord.createStatement(env.DB, row), ...notice(env, { key: `path_record:${user.id}:${path.id}`, user: user.id, at: issuedAt, ...say.pathRecord(row) })];
    }));
    return { paths, records: await PathRecord.forUser(env.DB, user.id) };
}

export async function completionFor(env, user) {
    const [{ paths, records }, surveys] = await Promise.all([issuePathRecords(env, user), CourseSurvey.forUser(env.DB, user.id)]);
    return { paths: paths.map(({ courses, ...path }) => ({ ...path, courses: courses.map(({ id, title_es, title_en, done }) => ({ id, title_es, title_en, done })) })), records: records.map(PathRecord.toPublic), surveys };
}

// Solo contesta quien ya terminó el curso; puede cambiar sus respuestas.
export async function saveSurvey(env, user, course, body) {
    const data = surveyInput(body);
    if (data.missing) throw badRequest('Contesta las tres preguntas, del 1 al 5.', { field: data.missing });
    if (!(await Certificate.forUser(env.DB, user.id)).some((row) => row.course_id === course)) throw forbidden('La encuesta se contesta al terminar el curso.');
    await CourseSurvey.save(env.DB, user.id, course, data, new Date().toISOString());
}
