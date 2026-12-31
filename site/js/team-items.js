// Lo que quien dirige pone en el calendario de su equipo, además de las clases. Lo usan el servidor y el campus: así piden lo mismo.
export const ITEM_KINDS = ['task', 'note', 'event', 'call'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Qué falta o está mal: { field, text: [es, en] }, o null. Solo una tarea puede ir sin día. */
export function itemProblem({ kind, dueOn, startsAt, endsAt, link }) {
    const wrong = (field, es, en) => ({ field, text: [es, en] });
    if (!dueOn && kind !== 'task') return wrong('due_on', 'Elige un día.', 'Choose a day.');
    if ([startsAt, endsAt].some((time) => time && !TIME.test(time))) return wrong('starts_at', 'Esa hora no es válida.', 'That time isn’t valid.');
    if (startsAt && !dueOn) return wrong('due_on', 'Para poner la hora, elige también el día.', 'To set a time, choose the day too.');
    if (endsAt && !startsAt) return wrong('starts_at', 'Pon también a qué hora empieza.', 'Add the start time too.');
    if (endsAt && endsAt <= startsAt) return wrong('ends_at', 'La hora en que termina va después de la hora en que empieza.', 'The end time must be after the start time.');
    if (link && !/^https:\/\/[^\s/]+\.\S+$/.test(link)) return wrong('link', 'Escribe el enlace completo; empieza con https://.', 'Enter the full link; it starts with https://.');
    return null;
}
