// Actividad de estudio del campus. DEMOSTRACIÓN: todo se guarda solo en este navegador (localStorage):
// días con estudio, meta semanal, posición de cada video, marcas con tiempo, cursos guardados,
// preferencias del reproductor, historial reciente y logros ya obtenidos.
import { demoAccount, courses, isForSale } from './data.js';
import { nextOnPaths } from './campus-trail.js';

export const keys = {
    activity: 'solara-demo-activity',
    goal: 'solara-demo-goal',
    positions: 'solara-demo-positions',
    marks: 'solara-demo-marks',
    saved: 'solara-demo-saved',
    prefs: 'solara-demo-prefs',
    log: 'solara-demo-log',
    badges: 'solara-demo-badges'
};

// Llama a `save` antes de salir de la página o de cambiar de pestaña, para anotar lo último (el minuto del video, la nota
// que se está escribiendo). Con servidor, `solara:leaving` llega antes de que campus-sync.js envíe lo pendiente: los
// oyentes de `pagehide` corren en el orden en que se registraron, y el suyo está de primero.
export function onLeave(save) {
    for (const name of ['solara:leaving', 'pagehide']) addEventListener(name, save);
    addEventListener('visibilitychange', () => { if (document.hidden) save(); }, true);
}

export const store = {
    read(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
    write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
};

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date, days) => { const copy = new Date(date); copy.setDate(copy.getDate() + days); return copy; };
const monday = (date) => addDays(startOfDay(date), -((date.getDay() + 6) % 7));

// ── Días de estudio ──
export const readActivity = () => store.read(keys.activity, {});
const isActive = (entry) => Boolean(entry) && (entry.lessons > 0 || entry.seconds >= 30);
function bump(field, amount) {
    const activity = readActivity();
    const key = dayKey();
    const entry = { lessons: 0, seconds: 0, ...activity[key] };
    entry[field] = Math.max(0, (entry[field] ?? 0) + amount);
    activity[key] = entry;
    store.write(keys.activity, activity);
}
export const addWatchSeconds = (seconds) => { if (seconds > 0) bump('seconds', Math.round(seconds)); };

export function recordLesson(course, lesson, completed) {
    bump('lessons', completed ? 1 : -1);
    if (completed) pushLog({ type: 'lesson', course, lesson });
}

export function streaks(activity = readActivity()) {
    const today = startOfDay(new Date());
    let cursor = isActive(activity[dayKey(today)]) ? today : addDays(today, -1);
    let current = 0;
    while (isActive(activity[dayKey(cursor)])) { current += 1; cursor = addDays(cursor, -1); }
    let best = 0;
    let run = 0;
    let previous = null;
    for (const key of Object.keys(activity).filter((day) => isActive(activity[day])).sort()) {
        const date = new Date(`${key}T12:00`);
        run = previous && Math.round((date - previous) / 864e5) === 1 ? run + 1 : 1;
        best = Math.max(best, run);
        previous = date;
    }
    return { current, best: Math.max(best, current), today: isActive(activity[dayKey(today)]) };
}

export function week(activity = readActivity()) {
    const now = new Date();
    const start = monday(now);
    const days = Array.from({ length: 7 }, (_, index) => {
        const date = addDays(start, index);
        const entry = { lessons: 0, seconds: 0, ...activity[dayKey(date)] };
        return { date, key: dayKey(date), ...entry, active: isActive(entry), isToday: dayKey(date) === dayKey(now), future: date > now };
    });
    return { days, lessons: days.reduce((sum, day) => sum + day.lessons, 0), seconds: days.reduce((sum, day) => sum + day.seconds, 0) };
}

// Lo que se hizo la semana pasada, de lunes a domingo. `week`: el lunes en que empezó esta.
export function lastWeek(activity = readActivity()) {
    const start = monday(new Date());
    const days = Array.from({ length: 7 }, (_, index) => ({ lessons: 0, seconds: 0, ...activity[dayKey(addDays(start, index - 7))] }));
    return { week: dayKey(start), lessons: days.reduce((sum, day) => sum + day.lessons, 0), seconds: days.reduce((sum, day) => sum + day.seconds, 0), active: days.filter(isActive).length };
}

// Mapa de las últimas `weeks` semanas: columnas de lunes a domingo, nivel 0–4 según la actividad del día.
export function heatmap(weeks = 12, activity = readActivity()) {
    const now = startOfDay(new Date());
    const start = addDays(monday(now), -7 * (weeks - 1));
    return Array.from({ length: weeks }, (_, column) => Array.from({ length: 7 }, (_, row) => {
        const date = addDays(start, column * 7 + row);
        const entry = { lessons: 0, seconds: 0, ...activity[dayKey(date)] };
        const score = entry.lessons * 2 + Math.floor(entry.seconds / 120);
        const level = !isActive(entry) ? 0 : score >= 6 ? 4 : score >= 4 ? 3 : score >= 2 ? 2 : 1;
        return { date, key: dayKey(date), ...entry, level, future: date > now };
    }));
}

// ── Meta semanal (clases por semana) ──
export const readGoal = () => Math.min(14, Math.max(1, Number(store.read(keys.goal, { perWeek: 3 }).perWeek) || 3));
export const saveGoal = (perWeek) => store.write(keys.goal, { perWeek: Math.min(14, Math.max(1, perWeek)) });

// ── Posición de cada video, para seguir donde quedó ──
export const readPosition = (course, lesson) => Number(store.read(keys.positions, {})[`${course}:${lesson}`]) || 0;
export function savePosition(course, lesson, seconds) {
    const positions = store.read(keys.positions, {});
    if (seconds > 0) positions[`${course}:${lesson}`] = Math.round(seconds); else delete positions[`${course}:${lesson}`];
    store.write(keys.positions, positions);
}
export const playedCourses = () => new Set(Object.keys(store.read(keys.positions, {})).map((key) => key.split(':')[0]));

// ── Marcas con tiempo dentro de un video ──
export const readMarks = () => store.read(keys.marks, []);
export function addMark({ course, lesson, time, text }) {
    const mark = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, course, lesson, time: Math.max(0, Math.floor(time)), text: text.trim(), created: Date.now() };
    store.write(keys.marks, [...readMarks(), mark]);
    pushLog({ type: 'mark', course, lesson });
    return mark;
}
// Corregir una nota conserva su id y su minuto: dos dispositivos la siguen viendo como una sola.
export const updateMark = (id, text) => store.write(keys.marks, readMarks().map((mark) => (mark.id === id ? { ...mark, text: text.trim() } : mark)));
export const removeMark = (id) => store.write(keys.marks, readMarks().filter((mark) => mark.id !== id));

// ── Cursos guardados para más adelante ──
export const readSaved = () => store.read(keys.saved, demoAccount.wishlist);
export function toggleSaved(id) {
    const saved = readSaved();
    const next = saved.includes(id) ? saved.filter((entry) => entry !== id) : [...saved, id];
    store.write(keys.saved, next);
    if (!saved.includes(id)) pushLog({ type: 'saved', course: id });
    return next.includes(id);
}

// ── Preferencias del reproductor ──
export const readPrefs = () => ({ speed: 1, autoplay: true, ...store.read(keys.prefs, {}) });
export const savePrefs = (patch) => store.write(keys.prefs, { ...readPrefs(), ...patch });

// ── Historial reciente ──
export const readLog = () => store.read(keys.log, []);
export function pushLog(entry) {
    store.write(keys.log, [{ ...entry, at: Date.now() }, ...readLog()].slice(0, 40));
}

// ── Recomendaciones ── primero el curso que sigue en cada ruta empezada (`path`); después los del mismo tema, antes los que
// ya se pueden comprar. `because`: el curso propio por el que sale. `skip`: los que la página ya muestra en otro lugar.
export function recommendations(items, limit = 6, skip = []) {
    const owned = new Set(items.map((item) => item.id));
    const weight = new Map();
    for (const item of items) weight.set(item.course.topic, (weight.get(item.course.topic) ?? 0) + 1 + item.completed);
    const next = nextOnPaths(items).map(({ course, path, after }) => ({ course, path, because: after }));
    for (const { course } of next) owned.add(course.id);
    const related = courses
        .filter((course) => !owned.has(course.id) && !course.archived && weight.has(course.topic))
        .map((course) => ({ course, score: weight.get(course.topic) * 10 + (isForSale(course) ? 5 : 0), because: items.filter((item) => item.course.topic === course.topic).sort((a, b) => b.completed - a.completed)[0] }))
        .sort((a, b) => isForSale(b.course) - isForSale(a.course) || b.score - a.score || a.course.lessons.length - b.course.lessons.length);
    return [...next, ...related].filter(({ course }) => !skip.includes(course.id)).slice(0, limit);
}

// ── Logros: se calculan con la actividad real de este navegador y se recuerdan una vez obtenidos ──
// `text` se lee cuando ya se ganó; `todo`, mientras falta.
const badgeList = [
    { id: 'first-lesson', icon: 'playFill', title: ['Primera clase', 'First lesson'], text: ['Completaste tu primera clase.', 'You completed your first lesson.'], todo: ['Completa tu primera clase.', 'Complete your first lesson.'], test: (c) => [c.done >= 1, `${Math.min(c.done, 1)}/1`] },
    { id: 'three-lessons', icon: 'flag', title: ['En marcha', 'Up and running'], text: ['Completaste 3 clases.', 'You completed 3 lessons.'], todo: ['Completa 3 clases.', 'Complete 3 lessons.'], test: (c) => [c.done >= 3, `${Math.min(c.done, 3)}/3`] },
    { id: 'first-course', icon: 'trophy', title: ['Primer curso', 'First course'], text: ['Terminaste todas las clases de un curso.', 'You finished every lesson of a course.'], todo: ['Termina todas las clases de un curso.', 'Finish every lesson of a course.'], test: (c) => [c.finished >= 1, `${Math.min(c.finished, 1)}/1`] },
    { id: 'all-courses', icon: 'award', title: ['Todo tu campus', 'Your whole campus'], text: ['Terminaste todos tus cursos.', 'You finished all your courses.'], todo: ['Termina todos tus cursos.', 'Finish all your courses.'], test: (c) => [c.finished === c.courses && c.courses > 0, `${c.finished}/${Math.max(c.courses, 1)}`] },
    { id: 'streak-3', icon: 'flame', title: ['Tres días seguidos', 'Three days in a row'], text: ['Estudiaste 3 días seguidos.', 'You studied 3 days in a row.'], todo: ['Estudia 3 días seguidos.', 'Study 3 days in a row.'], test: (c) => [c.best >= 3, `${Math.min(c.best, 3)}/3`] },
    { id: 'weekly-goal', icon: 'target', title: ['Meta cumplida', 'Goal reached'], text: ['Llegaste a tu meta semanal de clases.', 'You reached your weekly lesson goal.'], todo: ['Llega a tu meta semanal de clases.', 'Reach your weekly lesson goal.'], test: (c) => [c.week >= c.goal, `${Math.min(c.week, c.goal)}/${c.goal}`] },
    { id: 'first-mark', icon: 'notes', title: ['Buena observación', 'Good observation'], text: ['Guardaste una nota con marca de tiempo en un video.', 'You saved a timestamped note on a video.'], todo: ['Guarda una nota con marca de tiempo en un video.', 'Save a timestamped note on a video.'], test: (c) => [c.marks >= 1, `${Math.min(c.marks, 1)}/1`] },
    { id: 'explorer', icon: 'compass', title: ['Exploración', 'Explorer'], text: ['Reprodujiste una clase de cada uno de tus cursos.', 'You played a lesson from each of your courses.'], todo: ['Reproduce una clase de cada uno de tus cursos.', 'Play a lesson from each of your courses.'], test: (c) => [c.played >= c.courses && c.courses > 0, `${Math.min(c.played, c.courses)}/${Math.max(c.courses, 1)}`] }
];

export function badges(items) {
    const played = playedCourses();
    const context = {
        done: items.reduce((sum, item) => sum + item.completed, 0),
        finished: items.filter((item) => item.status === 'done').length,
        courses: items.length,
        best: streaks().best,
        week: week().lessons,
        goal: readGoal(),
        marks: readMarks().length,
        played: items.filter((item) => played.has(item.id)).length
    };
    const stored = store.read(keys.badges, {});
    const fresh = [];
    const list = badgeList.map((badge) => {
        const [now, progress] = badge.test(context);
        if (now && !stored[badge.id]) { stored[badge.id] = Date.now(); fresh.push(badge.id); }
        return { ...badge, text: stored[badge.id] ? badge.text : badge.todo, earned: Boolean(stored[badge.id]), earnedAt: stored[badge.id] ?? null, progress };
    });
    if (fresh.length) store.write(keys.badges, stored);
    return { list, fresh: list.filter((badge) => fresh.includes(badge.id)) };
}

// Borra la actividad del campus (no toca el progreso ni las notas). Se guarda vacía en vez de quitar la clave:
// si se quitara, otro dispositivo de la misma cuenta la creería pendiente de enviar y la volvería a subir.
export function clearActivity() {
    for (const key of [keys.activity, keys.positions, keys.badges]) store.write(key, {});
    store.write(keys.log, []);
}
