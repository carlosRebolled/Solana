// Tareas de los cursos en el panel de demostración: las mismas rutas que server/src/controllers/admin/CourseWorkController.js, sobre
// lo que guarda js/demo-coursework.js, que también usa el campus de demostración en este navegador.
import { load, accountName } from './store.js';
import { tr, lang } from '../../core/language.js';
import { ASSIGNMENT_STATUSES, DUE_KINDS, FILE_TYPES, KINDS, LIMITS, PROBLEMS, SHOW_ANSWERS, assignmentProblems, cleanMarks, cleanQuestions, cleanRubric, fileView, gradeAnswers, gradeRubric, hasQuestions, maxPoints } from '../../../js/coursework-rules.js';
import { changeDemoWork, readDemoWork, settle } from '../../../js/demo-coursework.js';

const now = () => new Date().toISOString();
// «Devueltas» son las que falta corregir: si ya entregó otra versión, la anterior queda solo en «Todas» (igual que Submission.js).
const answered = (row, rows) => rows.some((other) => other.user_id === row.user_id && other.assignment_id === row.assignment_id && other.attempt > row.attempt);
const STATUSES = { pending: (row) => row.status === 'submitted', returned: (row, index, rows) => row.status === 'returned' && !answered(row, rows), graded: (row) => row.status === 'graded', all: () => true };
const FIELD_OF = { delivery_none: 'allow_text', due_missing: 'due_on', days_missing: 'due_days', answers_never: 'show_answers' };
const sent = (row) => row.status !== 'draft';
const people = (total) => (total === 1 ? '1 persona' : `${total} personas`);
const bySent = (a, b) => a.submitted_at.localeCompare(b.submitted_at) || (a.id < b.id ? -1 : 1);

// `tools`: las utilidades de server.js (permisos, validación, registro), para no repetirlas aquí.
export function courseworkRoutes({ route, authorize, fail, reject, notFound, conflict, needsConfirmation, stale, checkVersion, commit, newId, text, bilingual, integer, oneOf, onOff, paginate, page, matches, userName, titles, lessonsOf, studentsOf, ABILITIES }) {
    const noAssignment = () => notFound('Tarea no encontrada.');
    const noSubmission = () => notFound('Entrega no encontrada. Quizá la persona entregó una versión nueva.');
    const find = (work, id) => work.assignments.find((row) => row.id === id) ?? noAssignment();
    const of = (work, id) => work.submissions.filter((row) => row.assignment_id === id);
    const inCourse = (work, course) => work.assignments.filter((row) => row.course_id === course).sort((a, b) => a.position - b.position);
    const course = (id) => load().courses.find((item) => item.id === id) ?? notFound('Curso no encontrado.');
    // Los ejemplos traen lo escrito en los dos idiomas; lo que escribe la persona, en el suyo.
    const written = (row, field) => (lang() === 'en' && row[`${field}_en`]) || row[field];
    // Lo entregado por alguien que ya no está (se borró su cuenta) no cuenta.
    const known = (work) => work.submissions.filter((row) => sent(row) && userName(load(), row.user_id));
    const lessonOf = (row) => lessonsOf(load(), row.course_id).find((lesson) => lesson.id === row.lesson_id)?.position ?? null;

    const flag = (value) => (typeof value === 'number' ? Boolean(value) : value);
    const publishable = (data) => {
        const [problem] = assignmentProblems(data);
        if (!problem) return;
        const message = PROBLEMS[problem.code][0];
        reject(400, 'bad_request', problem.question ? `Pregunta ${problem.question}: ${message}` : message, { field: FIELD_OF[problem.code] ?? 'questions', reason: problem.code, question: problem.question });
    };
    const day = (value) => {
        if (!value) return null;
        const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
        if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail(400, 'Escribe la fecha como año-mes-día, por ejemplo 2027-01-30.', 'due_on');
        return value;
    };
    // La misma validación que server/src/requests/coursework.js.
    function input(body, courseId, current = null) {
        const kind = oneOf(body.kind ?? current?.kind, KINDS, 'kind');
        const all = { due_kind: 'none', accept_late: 1, show_answers: (body.attempts ?? current?.attempts) ? 'exhausted' : 'never', allow_text: 1, allow_files: 1, file_types: [], questions: [], ...current, ...body };
        const lesson = all.lesson_id ? lessonsOf(load(), courseId).find((row) => row.id === all.lesson_id) ?? fail(400, 'Esa clase ya no está en el curso. Elige otra.', 'lesson_id') : null;
        const dueKind = oneOf(all.due_kind, DUE_KINDS, 'due_kind');
        const work = !hasQuestions(kind);
        if (!Array.isArray(all.questions)) fail(400, 'Las preguntas no son válidas. Vuelve a cargar la página.', 'questions');
        if (!Array.isArray(all.file_types)) fail(400, 'Los tipos de archivo no son válidos.', 'file_types');
        const data = {
            kind, lesson_id: lesson?.id ?? null, lesson: lesson?.position ?? null, status: oneOf(all.status, ASSIGNMENT_STATUSES, 'status', 'draft'),
            ...bilingual(all, 'title', { min: 3, max: LIMITS.title, required: true }), ...bilingual(all, 'instructions', { max: LIMITS.instructions }),
            due_kind: dueKind, due_on: dueKind === 'date' ? day(all.due_on) : null, due_days: dueKind === 'days' ? integer(all.due_days, 'due_days', { min: 1, max: 365, nullable: true }) : null, accept_late: onOff(flag(all.accept_late), 'accept_late'),
            attempts: kind === 'quiz' ? integer(all.attempts, 'attempts', { min: 1, max: LIMITS.attempts, nullable: true }) : null, pass_grade: kind === 'questionnaire' ? null : integer(all.pass_grade, 'pass_grade', { min: 1, max: 100, nullable: true }),
            show_answers: kind === 'quiz' ? oneOf(all.show_answers, SHOW_ANSWERS, 'show_answers') : 'submit', allow_text: work ? onOff(flag(all.allow_text), 'allow_text') : 0, allow_files: work ? onOff(flag(all.allow_files), 'allow_files') : 0,
            file_types: work ? Object.keys(FILE_TYPES).filter((ext) => all.file_types.includes(ext)) : [], questions: cleanQuestions(all.questions, kind), rubric: cleanRubric(all.rubric, kind)
        };
        if (data.questions.length > LIMITS.questions) fail(400, PROBLEMS.questions_many[0], 'questions');
        if (data.status === 'published') publishable(data);
        return data;
    }
    // El aviso en la campana del campus de demostración (demo-coursework.js → demoWorkNotices), una vez por tarea.
    const announce = (row, body) => {
        if (body.announce !== true || row.status !== 'published' || row.announced_at || course(row.course_id).status !== 'published') return 0;
        row.announced_at = now();
        return studentsOf(load(), row.course_id);
    };
    const teamView = ({ created_by: by, sample, announced_at: announced, ...row }) => ({ ...row, lesson: lessonOf(row), accept_late: Boolean(row.accept_late), allow_text: Boolean(row.allow_text), allow_files: Boolean(row.allow_files), points: maxPoints(row) });

    // ---------- Tareas ----------

    route('GET', '/api/admin/courses/:id/assignments', ({ id }) => {
        authorize('coursework');
        course(id);
        const work = readDemoWork();
        const assignments = inCourse(work, id).map((row) => {
            const { questions, instructions_es: es, instructions_en: en, ...item } = teamView(row);
            const rows = known(work).filter((entry) => entry.assignment_id === row.id);
            const persons = new Set(rows.map((entry) => entry.user_id));
            const tops = [...persons].map((user) => Math.max(...rows.filter((entry) => entry.user_id === user && entry.status === 'graded' && entry.grade !== null).map((entry) => entry.grade))).filter(Number.isFinite);
            return { ...item, question_count: questions.length, people: persons.size, waiting: rows.filter(STATUSES.pending).length, average: tops.length ? Math.round(tops.reduce((sum, grade) => sum + grade, 0) / tops.length * 10) / 10 : null };
        });
        return { assignments, students: studentsOf(load(), id) };
    });
    route('POST', '/api/admin/courses/:id/assignments', ({ id }, body) => {
        const user = authorize('coursework');
        course(id);
        const data = input(body, id);
        const { row, announced } = changeDemoWork((work) => {
            const at = now();
            const created = { id: newId('w'), course_id: id, position: Math.max(0, ...inCourse(work, id).map((item) => item.position)) + 1, ...data, questions_version: 1, published_at: data.status === 'published' ? at : null, created_by: user.id, created_at: at, updated_at: at };
            work.assignments.push(created);
            return { row: created, announced: announce(created, body) };
        });
        commit(user, 'assignment.create', row.id, { title: row.title_es, kind: row.kind, status: row.status });
        return { id: row.id, updated_at: row.updated_at, announced };
    });
    route('PUT', '/api/admin/courses/:id/assignments/order', ({ id }, body) => {
        const user = authorize('coursework');
        changeDemoWork((work) => {
            const current = inCourse(work, id);
            const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))] : [];
            if (ids.length !== current.length || current.some((row) => !ids.includes(row.id))) fail(400, 'La lista de tareas no coincide con las del curso: alguien la cambió mientras tanto. Vuelve a cargar la página.', 'ids');
            for (const row of current) row.position = ids.indexOf(row.id) + 1;
        });
        commit(user, 'assignment.reorder', id);
        return { ok: true };
    });
    route('GET', '/api/admin/assignments/:id', ({ id }) => {
        authorize('coursework');
        const work = readDemoWork();
        const row = find(work, id);
        const { title: courseTitle, title_en: courseTitleEn } = titles(load(), row.course_id);
        return {
            assignment: { ...teamView(row), course_title: courseTitle, course_title_en: courseTitleEn, delivered: known(work).filter((item) => item.assignment_id === id).length, drafts: of(work, id).filter((item) => !sent(item)).length },
            lessons: lessonsOf(load(), row.course_id).map(({ id: lesson, position, title_es, title_en }) => ({ id: lesson, position, title_es, title_en }))
        };
    });
    route('PUT', '/api/admin/assignments/:id', ({ id }, body) => {
        const user = authorize('coursework');
        const { before, row, announced } = changeDemoWork((work) => {
            const saved = find(work, id);
            const previous = saved.status;
            const data = input(body, saved.course_id, saved);
            if (data.kind !== saved.kind && of(work, id).length) conflict('Ya hay personas trabajando en esta tarea: no se puede cambiar su tipo. Crea otra.', 'kind');
            checkVersion(saved, body);
            const changed = JSON.stringify(saved.questions) !== JSON.stringify(data.questions);
            Object.assign(settle(saved), data, { questions_version: saved.questions_version + Number(changed), published_at: data.status === 'published' ? saved.published_at ?? now() : saved.published_at, updated_at: now() });
            return { before: previous, row: saved, announced: announce(saved, body) };
        });
        commit(user, `assignment.${before === row.status ? 'update' : { published: 'publish', archived: 'archive', draft: 'unpublish' }[row.status]}`, id, { title: row.title_es });
        return { ok: true, updated_at: row.updated_at, announced };
    });
    route('DELETE', '/api/admin/assignments/:id', ({ id }, body, query, confirmed) => {
        const user = authorize('coursework');
        const row = changeDemoWork((work) => {
            const saved = find(work, id);
            const rows = of(work, id);
            if (rows.some(sent)) conflict('Esta tarea ya tiene entregas. Archívala en lugar de borrarla.');
            const drafts = rows.length;
            if (drafts && !confirmed) needsConfirmation(`${people(drafts)} ${drafts === 1 ? 'empezó' : 'empezaron'} esta tarea y todavía no la ${drafts === 1 ? 'entrega' : 'entregan'}. Si la borras, se pierde lo que ${drafts === 1 ? 'escribió' : 'escribieron'}. ¿Borrarla de todas formas?`, { drafts });
            work.assignments = work.assignments.filter((item) => item !== saved);
            work.submissions = work.submissions.filter((item) => item.assignment_id !== id);
            return saved;
        });
        commit(user, 'assignment.delete', id, { title: row.title_es, course: row.course_id });
        return { ok: true };
    });
    route('POST', '/api/admin/assignments/:id/duplicate', ({ id }) => {
        const user = authorize('coursework');
        const cut = (title, tail) => `${[...title].slice(0, LIMITS.title - tail.length).join('')}${tail}`;
        const copy = changeDemoWork((work) => {
            const { sample, announced_at: announced, ...row } = structuredClone(find(work, id));
            const at = now();
            const created = { ...row, id: newId('w'), status: 'draft', position: Math.max(...inCourse(work, row.course_id).map((item) => item.position)) + 1, title_es: cut(row.title_es, ' (copia)'), title_en: cut(row.title_en, ' (copy)'), questions_version: 1, published_at: null, created_by: user.id, created_at: at, updated_at: at };
            work.assignments.push(created);
            return created;
        });
        commit(user, 'assignment.duplicate', copy.id, { title: copy.title_es });
        return { id: copy.id, updated_at: copy.updated_at };
    });

    // ---------- Entregas ----------

    // Quien no puede ver Personas ve nombres, no correos.
    function listed(work, user, row) {
        const person = userName(load(), row.user_id);
        const task = find(work, row.assignment_id);
        return {
            id: row.id, assignment_id: task.id, attempt: row.attempt, status: row.status, points: row.points, max_points: row.max_points, grade: row.grade, number: row.number, late: Boolean(row.late), submitted_at: row.submitted_at, graded_at: row.graded_at, updated_at: row.updated_at,
            name: person.full_name, language: person.language ?? lang(), kind: task.kind, title_es: task.title_es, title_en: task.title_en, course_id: task.course_id, ...titles(load(), task.course_id, 'course_title'), graded_by_name: row.graded_by ? accountName(userName(load(), row.graded_by)?.full_name) ?? null : null,
            files: work.files.filter((file) => file.submission_id === row.id).length, ...(ABILITIES.users(user) ? { email: person.email, user_id: row.user_id } : {})
        };
    }
    const reader = (query) => (name) => String((typeof query.get === 'function' ? query.get(name) : query[name]) ?? '').trim();
    const statusOf = (get, fallback) => (get('status') in STATUSES ? get('status') : fallback);
    function filtered(work, user, get) {
        const kind = KINDS.includes(get('kind')) ? get('kind') : '';
        return known(work).filter((row) => {
            const task = find(work, row.assignment_id);
            const person = userName(load(), row.user_id);
            return (!get('course') || task.course_id === get('course')) && (!kind || task.kind === kind) && (!get('assignment') || task.id === get('assignment'))
                && get('q').split(/\s+/).every((word) => matches(word, person.full_name, ABILITIES.users(user) ? person.email : '', task.title_es, task.title_en, row.number));
        }).sort(bySent);
    }
    // Lo que falta por revisar, de lo más viejo a lo más nuevo; lo demás, al revés.
    const queue = (rows, status) => { const found = rows.filter(STATUSES[status]); return status === 'pending' ? found : found.reverse(); };
    const waiting = () => { const rows = known(readDemoWork()).filter(STATUSES.pending).sort(bySent); return { pending: rows.length, oldest: rows[0]?.submitted_at ?? null }; };

    function submissionPage(user, id, query) {
        const work = readDemoWork();
        const row = known(work).find((item) => item.id === id) ?? noSubmission();
        const task = find(work, row.assignment_id);
        const own = known(work).filter((item) => item.assignment_id === task.id && item.user_id === row.user_id).sort((a, b) => a.attempt - b.attempt);
        const quiz = task.kind === 'quiz';
        const status = statusOf(reader(query), 'pending');
        // También si esta ya no está en la lista: se acaba de calificar.
        const around = queue([...new Set([...filtered(work, user, reader(query)).filter(STATUSES[status]), row])].sort(bySent), 'all');
        if (status === 'pending') around.reverse();
        const at = around.indexOf(row);
        const answers = written(row, 'answers');
        const last = own.at(-1).id === id;
        return {
            submission: { ...listed(work, user, row), text: written(row, 'body'), answers, questions: row.questions ?? [], marks: row.marks, feedback: row.feedback, results: quiz ? gradeAnswers(row.questions, answers, row.marks).results : null, files: work.files.filter((file) => file.submission_id === id).map(fileView) },
            assignment: { id: task.id, status: task.status, instructions_es: task.instructions_es, instructions_en: task.instructions_en, pass_grade: task.pass_grade, rubric: task.rubric ?? [], lesson: lessonOf(task) },
            history: own.filter((item) => item.id !== id).reverse().map(({ id: other, number, attempt, status: state, submitted_at, graded_at, grade, late, feedback }) => ({ id: other, number, attempt, status: state, submitted_at, graded_at, grade, late: Boolean(late), feedback })),
            can_review: quiz || last, can_return: !quiz && last, previous: around[at - 1]?.id ?? null, next: around[at + 1]?.id ?? null
        };
    }
    route('GET', '/api/admin/submissions', (params, body, query) => {
        const user = authorize('coursework');
        if (query.get('only') === 'counts') return waiting();
        const work = readDemoWork();
        const rows = filtered(work, user, reader(query));
        const status = statusOf(reader(query), 'pending');
        const totals = Object.fromEntries(Object.entries(STATUSES).map(([name, belongs]) => [name, rows.filter(belongs).length]));
        const { rows: shown, ...rest } = paginate(queue(rows, status), page(query));
        return { submissions: shown.map((row) => listed(work, user, row)), ...rest, totals };
    });
    route('GET', '/api/admin/submissions/:id', ({ id }, body, query) => submissionPage(authorize('coursework'), id, query));
    route('PUT', '/api/admin/submissions/:id/grade', ({ id }, body, query) => {
        const user = authorize('coursework');
        const action = oneOf(body.action, ['grade', 'return'], 'action');
        const feedback = text(String(body.feedback ?? '').replace(/\r\n?/g, '\n'), 'feedback', { max: LIMITS.feedback });
        if (action === 'return' && !feedback) fail(400, 'Escribe qué hay que corregir.', 'feedback');
        const { row, task } = changeDemoWork((work) => {
            const saved = known(work).find((item) => item.id === id) ?? noSubmission();
            const assignment = find(work, saved.assignment_id);
            const quiz = assignment.kind === 'quiz';
            if (quiz && action === 'return') fail(400, 'Un quiz no se devuelve: califícalo y, si hace falta, dale más intentos.', 'action');
            const review = { status: action === 'return' ? 'returned' : 'graded', marks: saved.marks, points: null, grade: null, feedback };
            if (action === 'grade' && quiz) {
                review.marks = cleanMarks(saved.questions, { ...saved.marks, ...(body.points && typeof body.points === 'object' ? body.points : {}) });
                const result = gradeAnswers(saved.questions, saved.answers, review.marks);
                if (result.pending.length) reject(400, 'bad_request', 'Falta poner los puntos de alguna pregunta abierta.', { field: 'points', reason: 'marks', questions: result.pending });
                Object.assign(review, { points: result.points, grade: result.grade });
            } else if (action === 'grade' && assignment.rubric?.length) {
                const result = gradeRubric(assignment.rubric, body.points);
                if (result.pending.length) reject(400, 'bad_request', 'Falta poner los puntos de algún criterio.', { field: 'points', reason: 'marks', questions: result.pending });
                Object.assign(review, { marks: { rubric: result.rows }, points: result.grade, grade: result.grade });
            } else if (action === 'grade' && assignment.kind !== 'questionnaire') {
                if (['', null, undefined].includes(body.points) || typeof body.points === 'object') fail(400, 'Escribe la nota, del 0 al 100.', 'points');
                review.points = review.grade = integer(body.points, 'points', { min: 0, max: 100 });
            }
            if (body.updated_at && body.updated_at !== saved.updated_at) stale();
            if (!quiz && known(work).some((item) => item.assignment_id === assignment.id && item.user_id === saved.user_id && item.attempt > saved.attempt)) conflict('La persona ya entregó una versión nueva de este trabajo. Revisa esa.');
            const at = now();
            Object.assign(settle(saved), review, { graded_by: user.id, graded_at: at, updated_at: at });
            return { row: saved, task: assignment };
        });
        commit(user, action === 'return' ? 'submission.return' : 'submission.grade', id, { title: task.title_es, attempt: row.attempt, ...(row.grade === null ? {} : { grade: row.grade }) });
        return { ok: true, ...submissionPage(user, id, query) };
    });

    // ---------- Para el resto del panel de demostración ----------

    const KIND_NAMES = () => ({ quiz: 'Quiz', questionnaire: tr('Cuestionario', 'Questionnaire'), written: tr('Trabajo escrito', 'Written work'), field: tr('Actividad de campo', 'Field activity') });
    const STATUS_NAMES = (kind) => ({ submitted: tr('Por revisar', 'To review'), returned: tr('Devuelta', 'Returned'), graded: kind === 'questionnaire' ? tr('Leída', 'Read') : tr('Calificada', 'Graded') });
    return {
        waiting,
        // Las tareas de un curso a su copia, en borrador. `lessons`: [[clase, su copia], …].
        copyCourse(user, from, to, lessons) {
            const copies = new Map(lessons);
            changeDemoWork((work) => {
                const at = now();
                for (const saved of inCourse(work, from).filter((row) => row.status !== 'archived')) {
                    const { sample, announced_at: announced, ...row } = structuredClone(saved);
                    work.assignments.push({ ...row, id: newId('w'), course_id: to, lesson_id: copies.get(row.lesson_id) ?? null, status: 'draft', due_kind: row.due_kind === 'date' ? 'none' : row.due_kind, due_on: null, questions_version: 1, published_at: null, created_by: user.id, created_at: at, updated_at: at });
                }
            });
        },
        // Las filas de la descarga (lists.js → EXPORTS), con el encabezado en español.
        exported(user, get) {
            const work = readDemoWork();
            return filtered(work, user, get).filter(STATUSES[statusOf(get, 'pending')]).map((row) => {
                const item = listed(work, user, row);
                return {
                    'Número': row.number, Entregada: row.submitted_at, Nombre: item.name, Curso: tr(item.course_title, item.course_title_en), Tarea: tr(item.title_es, item.title_en), Tipo: KIND_NAMES()[item.kind], Intento: row.attempt, Estado: STATUS_NAMES(item.kind)[row.status],
                    'Fuera de fecha': row.late ? tr('Sí', 'Yes') : 'No', Nota: row.grade, Archivos: item.files, Revisada: row.graded_at, 'Comentario del equipo': row.feedback
                };
            });
        },
        // Cómo se nombra una tarea o una entrega en el registro de cambios.
        targetName(area, id, language) {
            const work = readDemoWork();
            const row = area === 'submission' ? work.submissions.find((item) => item.id === id) : null;
            const task = work.assignments.find((item) => item.id === (row ? row.assignment_id : id));
            if (!task) return null;
            return row ? [userName(load(), row.user_id)?.full_name, task[`title_${language}`]].filter(Boolean).join(' · ') : `${titles(load(), task.course_id)[language === 'en' ? 'title_en' : 'title']} · ${task[`title_${language}`]}`;
        },
        delivered: (course) => { const work = readDemoWork(); return work.submissions.some((row) => sent(row) && work.assignments.some((item) => item.id === row.assignment_id && item.course_id === course)); },
        // Al borrar un curso o una cuenta, lo suyo se va con ellos.
        forgetCourse: (id) => changeDemoWork((work) => {
            const gone = new Set(work.assignments.filter((row) => row.course_id === id).map((row) => row.id));
            work.assignments = work.assignments.filter((row) => !gone.has(row.id));
            work.submissions = work.submissions.filter((row) => !gone.has(row.assignment_id));
        }),
        forgetPerson: (id) => changeDemoWork((work) => { work.submissions = work.submissions.filter((row) => row.user_id !== id); })
    };
}
