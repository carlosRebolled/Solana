// La formación de un equipo: la ruta de cursos de una organización (la elige Solara), a quién se le asigna cada uno y cómo va cada
// persona. Quien dirige ve el avance, las notas y qué repasar; nunca las respuestas, los textos ni los archivos.
import { badRequest, conflict, needsConfirmation, notFound } from '../lib/http.js';
import { lessonsOpen, schoolToday } from '../lib/courseSale.js';
import { Course } from '../models/Course.js';
import { OrganizationCourse } from '../models/OrganizationCourse.js';
import { send, snapshot } from './TeamLifeService.js';
import { ensureQuota } from './TeamGrowthService.js';
import { Organization } from '../models/Organization.js';
import { notice, students } from './NotificationService.js';
import { windowState } from '../../../site/js/course-window.js';
import * as say from '../views/notifications.js';

// Una nota menor que esta, o que la mínima para aprobar, deja el tema por reforzar.
const REVIEW_BELOW = 80;
const NOTICES_AT_ONCE = 20;

// Solo cursos con las clases abiertas. Uno que ya estaba en la ruta se queda aunque después se archive.
export async function checkTrack(env, courses, before = []) {
    for (const id of courses.filter((course) => !before.includes(course))) {
        const course = await Course.find(env.DB, id);
        if (!course) throw notFound('Curso no encontrado.');
        if (course.status === 'archived' || !lessonsOpen(course)) throw conflict('La ruta solo puede llevar cursos que ya estén abiertos.', { field: 'courses' });
    }
}

// Quitar un curso que ya está asignado se confirma antes de guardar nada.
export async function confirmTrack(env, id, courses) {
    const losing = await OrganizationCourse.losing(env.DB, id, courses);
    if (losing) throw needsConfirmation(`${students(losing)} ${losing === 1 ? 'tiene' : 'tienen'} asignado un curso que quitaste de la ruta y ${losing === 1 ? 'dejará' : 'dejarán'} de verlo. Su avance se conserva. ¿Quitarlo?`, { people: losing });
}
export async function saveTrack(env, id, courses) {
    const records = await snapshot(env, id);
    await env.DB.batch([...OrganizationCourse.trackStatements(env.DB, id, courses), ...OrganizationCourse.accessStatements(env.DB, id, new Date().toISOString()), ...records]);
}

export async function assign(env, { organization, course: courseId, by, everyone, people, due_on: dueOn, opens_on: opensOn }) {
    const course = (await OrganizationCourse.track(env.DB, organization.id)).find((row) => row.course_id === courseId);
    if (!course) throw notFound('Ese curso no está en la ruta de tu organización.');
    const before = new Set(await OrganizationCourse.assignedTo(env.DB, organization.id, courseId));
    if (organization.course_quota) {
        const chosen = everyone ? (await Organization.members(env.DB, organization.id)).filter((row) => row.seat && !row.waiting).map((row) => row.user_id) : people;
        await ensureQuota(env, organization, chosen.filter((user) => !before.has(user)));
    }
    const [records, at] = [await snapshot(env, organization.id), new Date().toISOString()];
    await env.DB.batch([...OrganizationCourse.assignStatements(env.DB, { id: organization.id, course: courseId, everyone, people, dueOn, opensOn, by: by.id, at }), ...OrganizationCourse.accessStatements(env.DB, organization.id, at), ...records]);
    // A quien se le acaba de asignar le llega un aviso a su campus.
    const now = await OrganizationCourse.assignedTo(env.DB, organization.id, courseId);
    const added = now.filter((user) => !before.has(user));
    const content = say.teamCourse({ organization: organization.name, course: { ...course, id: courseId }, dueOn, opensOn: upcoming(opensOn) });
    for (let from = 0; from < added.length; from += NOTICES_AT_ONCE) {
        await env.DB.batch(added.slice(from, from + NOTICES_AT_ONCE).flatMap((user) => notice(env, { key: `team_course:${organization.id}:${user}:${courseId}:${at}`, user, course: courseId, at, ...content }, ['enrolled', user, courseId])));
    }
    // A quien ya lo tenía se le dice, una vez al día, que cambió cuándo lo puede ver.
    if (opensOn !== course.opens_on || dueOn !== course.due_on) {
        const dates = say.teamWindow({ organization: organization.name, course: { ...course, id: courseId }, opensOn: upcoming(opensOn), dueOn });
        await send(env, now.filter((user) => before.has(user)), (user) => notice(env, { key: `team_window:${organization.id}:${user}:${courseId}:${schoolToday()}`, user, course: courseId, ...dates }));
    }
    return { people: now.length, added: added.length };
}

// El día en que abre, solo si todavía no llega.
const upcoming = (day) => (day && day > schoolToday() ? day : null);

/** Más días para una persona en un curso, sin mover la fecha de las demás. Sin fecha, vuelve a la del curso. */
export async function extend(env, { organization, course: courseId, person, due_on: dueOn }) {
    const course = (await OrganizationCourse.track(env.DB, organization.id)).find((row) => row.course_id === courseId);
    if (!course) throw notFound('Ese curso no está en la ruta de tu organización.');
    if (dueOn && !course.due_on) throw conflict('Ese curso no tiene fecha de fin.');
    if (dueOn && dueOn <= course.due_on) throw badRequest('Elige un día después de la fecha de fin del curso.', { field: 'due_on' });
    if (!(await OrganizationCourse.setDue(env.DB, organization.id, courseId, person, dueOn))) throw notFound('Esa persona ya no tiene este curso asignado.');
    if (dueOn) await env.DB.batch(notice(env, { key: `team_due:${organization.id}:${person}:${courseId}:${dueOn}`, user: person, ...say.teamDue({ organization: organization.name, id: organization.id, course, dueOn }) }));
}
/** El día de cada clase, para todo el que tenga el curso. Se avisa una sola vez por curso y día, aunque se cambien varias. */
export async function setLessonDates(env, { organization, course: courseId, dates }) {
    const course = (await OrganizationCourse.track(env.DB, organization.id)).find((row) => row.course_id === courseId);
    if (!course) throw notFound('Ese curso no está en la ruta de tu organización.');
    const before = new Map((await OrganizationCourse.lessonDates(env.DB, organization.id)).filter((row) => row.course_id === courseId).map((row) => [row.id, row.due_on]));
    if (dates.some((row) => !before.has(row.lesson))) throw notFound('Esa clase ya no está en el curso.');
    const changed = dates.filter((row) => before.get(row.lesson) !== row.due_on);
    if (changed.some((row) => row.due_on && windowState({ opensOn: course.opens_on, dueOn: course.due_on }, row.due_on) !== 'open')) throw badRequest('Elige un día en que el curso esté abierto para tu equipo.', { field: 'dates' });
    if (!changed.length) return { changed: 0, people: 0 };
    await env.DB.batch(changed.map((row) => OrganizationCourse.lessonDateStatement(env.DB, organization.id, courseId, row.lesson, row.due_on)));
    const people = await OrganizationCourse.assignedTo(env.DB, organization.id, courseId);
    const content = say.teamLessons({ organization: organization.name, course });
    await send(env, people, (user) => notice(env, { key: `team_lessons:${organization.id}:${user}:${courseId}:${schoolToday()}`, user, course: courseId, ...content }));
    return { changed: changed.length, people: people.length };
}
/** Las clases de cada curso de la ruta con su día: curso → [{ id, titleEs, titleEn, dueOn }]. */
export async function lessonDates(env, id) {
    const byCourse = new Map();
    for (const row of await OrganizationCourse.lessonDates(env.DB, id)) byCourse.set(row.course_id, [...byCourse.get(row.course_id) ?? [], { id: row.id, ...titles(row), dueOn: row.due_on }]);
    return byCourse;
}

// La fecha que le toca a una persona: la suya solo cuenta si le da más días que la del curso.
const dueFor = (own, course) => (course && own > course ? own : course ?? null);

const titles = (row) => ({ titleEs: row.title_es, titleEn: row.title_en });

// Cómo va una tarea: la mejor nota, o en qué quedó la última entrega.
function workView(work, sent) {
    const grades = sent.filter((row) => row.status === 'graded' && row.grade !== null).map((row) => row.grade);
    const grade = grades.length ? Math.max(...grades) : null;
    return { ...titles(work), kind: work.kind, status: sent.some((row) => row.status === 'graded') ? 'graded' : sent.at(-1)?.status ?? 'todo', grade, submittedAt: sent.at(-1)?.submitted_at ?? null };
}

// Los días (de Costa Rica) en que vio alguna clase: el informe cuenta con ellos a quienes estudiaron entre dos fechas.
const studiedDays = (times) => [...new Set((times ?? '').split(',').filter(Boolean).map((at) => schoolToday(new Date(at))))].sort();

// Cómo va una persona en un curso que le asignaron. `works`: las tareas del curso; `sent`: lo que ella entregó.
export function courseProgress(row, { due_on: courseDue, opens_on: opensOn = null }, works, sent, today = schoolToday()) {
    const dueOn = dueFor(row.due_on, courseDue);
    const list = works.map((work) => ({ work, view: workView(work, sent.filter((item) => item.assignment_id === work.id)) }));
    const passed = ({ work, view }) => work.kind !== 'quiz' || (view.status === 'graded' && (view.grade ?? 0) >= (work.pass_grade ?? 0));
    const finished = Boolean(row.folio) || (row.lessons > 0 && row.done >= row.lessons && list.every(passed));
    const grades = list.map(({ view }) => view.grade).filter((grade) => grade !== null);
    const weak = list.filter(({ work, view }) => view.grade !== null && view.grade < Math.max(REVIEW_BELOW, work.pass_grade ?? 0));
    const topics = new Map(weak.map(({ work }) => [work.lesson_es ?? work.title_es, { titleEs: work.lesson_es ?? work.title_es, titleEn: work.lesson_en ?? work.title_en }]));
    return {
        course: row.course_id, done: Math.min(row.done, row.lessons), lessons: row.lessons, lastAt: row.last_at, studied: studiedDays(row.studied), assignedAt: row.assigned_at, dueOn, extended: Boolean(dueOn) && dueOn !== courseDue, opensOn, access: windowState({ opensOn, dueOn }, today),
        state: finished ? 'finished' : row.done || list.some(({ view }) => view.status !== 'todo') ? 'started' : 'new',
        // A quien se le asignó después de la fecha no se le cuenta como atraso.
        late: !finished && Boolean(dueOn) && today > dueOn && schoolToday(new Date(row.assigned_at)) <= dueOn,
        grade: grades.length ? Math.round(grades.reduce((sum, grade) => sum + grade, 0) / grades.length) : null,
        topics: [...topics.values()], works: list.map(({ view }) => view), folio: row.folio ?? null, finishedAt: row.issued_at ?? null
    };
}

// La ruta y el avance. `userId`: solo el de esa persona, para su propia vista.
export async function training(env, id, userId = null) {
    const [track, { assigned, works, submissions }] = await Promise.all([OrganizationCourse.track(env.DB, id), OrganizationCourse.progress(env.DB, id, userId)]);
    const people = new Map();
    for (const course of track) {
        const own = works.filter((work) => work.course_id === course.course_id);
        for (const row of assigned.filter((item) => item.course_id === course.course_id)) {
            people.set(row.user_id, [...people.get(row.user_id) ?? [], courseProgress(row, course, own, submissions.filter((item) => item.user_id === row.user_id))]);
        }
    }
    return {
        track: track.map((row) => ({ id: row.course_id, ...titles(row), lessons: row.lessons, everyone: Boolean(row.everyone), dueOn: row.due_on, opensOn: row.opens_on })),
        of: (user) => people.get(user) ?? []
    };
}
