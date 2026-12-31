// Las páginas del cuaderno de un curso (#notes): una por clase, otra por su práctica y otra por cada tarea que va después de esa
// clase. Cada página es una nota aparte dentro de `solara-demo-notes`, que guarda notebook.js.
import { hasPractice } from './campus-practice.js';
import { courseWork } from './coursework.js';
import { noteKey } from './notebook.js';

const practiceKey = (course, index) => `${course}:p${index}`;
const taskKey = (course, id) => `${course}:t:${id}`;

// { key, kind: 'lesson' | 'practice' | 'task' | 'other', lesson?, task? }, en el orden en que se estudian.
export function pagesOf(item, notes) {
    const { lessons } = item.course;
    const tasks = (lesson) => courseWork(item.id, lesson).map((task) => ({ key: taskKey(item.id, task.id), kind: 'task', task }));
    const pages = [...lessons.flatMap((_, lesson) => [
        { key: noteKey(item.id, lesson), kind: 'lesson', lesson },
        ...(hasPractice(item.course, lesson) ? [{ key: practiceKey(item.id, lesson), kind: 'practice', lesson }] : []),
        ...tasks(lesson + 1)
    ]), ...tasks(null)];
    // Un curso que todavía no tiene clases también tiene dónde escribir.
    if (!lessons.length) pages.unshift({ key: item.id, kind: 'other' });
    // Lo escrito en una clase o una tarea que ya no está no se esconde.
    const known = new Set(pages.map(({ key }) => key));
    return [...pages, ...Object.keys(notes).filter((key) => key.startsWith(`${item.id}:`) && !known.has(key) && notes[key]?.trim()).map((key) => ({ key, kind: 'other' }))];
}
export const hasNotes = (notes, course) => Object.entries(notes).some(([key, text]) => (key === course || key.startsWith(`${course}:`)) && text?.trim());
