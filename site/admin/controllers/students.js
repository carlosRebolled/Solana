// Controlador de los estudiantes de un curso (#/cursos/<id>/estudiantes).
import { startList, bindFilters, bindRowMenus, busy } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { can } from '../core/state.js';
import { Students } from '../models/people.js';
import { Chats } from '../models/chat.js';
import { exportUrl } from '../models/site.js';
import { composeMail } from './mails.js';
import { studentsPage, studentQuery, STUDENT_FILTERS } from '../views/students.js';

export async function index({ el, id, query }) {
    startList(el, 'Estudiantes');
    const filters = readFilters(query, STUDENT_FILTERS);
    const named = can('users');
    const [data, csv] = await Promise.all([Students.list(id, { ...studentQuery(filters), page: Number(query.get('page')) || 1 }), named ? exportUrl('students', { ...studentQuery(filters), course: id }) : '']);
    el.innerHTML = studentsPage({ data, filters, exportUrl: csv, canMail: can('mail'), canNotify: can('notify') });
    if (!named) return;

    el.querySelector('tbody').addEventListener('click', (event) => {
        const button = event.target.closest('button');
        const student = data.students.find((item) => item.id === event.target.closest('[data-id]')?.dataset.id);
        if (!button || !student) return;
        if (button.matches('[data-write]')) composeMail(button, { title: `Escribir a ${student.full_name}`, to: student.email, name: student.full_name, subject: `Tu curso «${data.course.title}»`, fixed: true });
        if (button.matches('[data-chat]')) busy(button, async () => { location.hash = `#/chat/${encodeURIComponent((await Chats.open(student.id)).id)}`; });
    });
    bindRowMenus(el);
    bindFilters(el, `cursos/${encodeURIComponent(id)}/estudiantes`);
}
