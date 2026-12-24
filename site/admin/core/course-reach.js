// Hasta dónde llegan los estudiantes de un curso, clase por clase. Solo números: la usan la ficha del curso y la página de
// estudiantes, y vale igual para quien no puede ver nombres.

// Con menos personas o una diferencia de una sola, señalar una clase no diría nada.
export const REACH = { students: 5, stopped: 2 };
export const STOPPED_MIN = 3; // personas detenidas, para decir en qué clase se quedó la mayoría

// `lessons`: las clases en orden; `completions`: [{ position, total }]; `enrollments`: cuántas personas tienen el curso.
export function courseReach({ lessons, completions, enrollments }) {
    // Un borrador no lo ve quien estudia: no puede ser donde se detuvo.
    lessons = lessons.filter((lesson) => lesson.status !== 'draft');
    const done = new Map(completions.map((row) => [row.position, row.total]));
    // Alguien puede haber perdido el acceso después de completar una clase: el total nunca es menor que lo hecho.
    const total = Math.max(enrollments, 0, ...lessons.map((lesson) => done.get(lesson.position) ?? 0));
    const steps = lessons.map((lesson) => ({ lesson, done: done.get(lesson.position) ?? 0 }));
    let stop = null;
    if (total >= REACH.students) {
        steps.forEach((step, index) => {
            const before = steps[index - 1]?.done ?? 0; // quien no hizo la primera no se detuvo: no ha empezado
            const stopped = before - step.done;
            if (stopped >= REACH.stopped && stopped > (stop?.stopped ?? 0)) stop = { lesson: step.lesson, before: steps[index - 1].lesson, stopped, of: before };
        });
    }
    return { total, steps, stop };
}
