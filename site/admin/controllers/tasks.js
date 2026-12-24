// Controlador de «Agenda del equipo».
import { busy, fail, redraw } from '../core/ui.js';
import { Desk, Tasks } from '../models/team.js';
import { agendaCard, agendaRange, monthOf, tasksPage, viewOf } from '../views/tasks.js';
import { bindTasks, countTasks, openTask } from './team.js';

export async function index({ el, query }) {
    const slug = query.get('ver') ?? '';
    const page = Number(query.get('page')) || 1;
    const loadTasks = () => Tasks.list({ view: viewOf(slug)[1], page });
    // Si la agenda falla, las tareas salen igual.
    const loadAgenda = async (month) => ({ month, selected: null, ...(await Desk.agenda(agendaRange(month))) });
    let [data, agenda] = await Promise.all([loadTasks(), loadAgenda(monthOf(query.get('mes'))).catch((error) => { if (error.status === 401) throw error; return null; })]);
    const html = () => tasksPage({ data, slug, agenda });
    el.innerHTML = html();
    countTasks(data.counts.mine);

    const reload = async () => {
        try { [data, agenda] = await Promise.all([loadTasks(), agenda && loadAgenda(agenda.month).then((next) => ({ ...next, selected: agenda.selected }))]); } catch (error) { return fail(error); }
        if (!el.isConnected) return undefined;
        redraw(el, html(), ['.adm-chips', '#team-list', '#agenda']);
        return undefined;
    };
    bindTasks(el, { find: (id) => data.tasks.find((task) => task.id === id) ?? agenda?.items.find((item) => item.type === 'task' && item.id === id)?.task, changed: reload });

    // Otro mes, o un solo día. El cursor del teclado se queda en el botón que se usó.
    function drawAgenda(mark) {
        const box = document.createElement('template');
        box.innerHTML = agendaCard(agenda);
        el.querySelector('#agenda').replaceWith(box.content);
        (el.querySelector(mark) ?? el.querySelector('#agenda [data-month]')).focus({ preventScroll: true });
    }
    el.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.matches('#new-task, [data-task-new]')) busy(button, () => openTask({ onSaved: reload }));
        else if (button.matches('[data-month]')) {
            const side = button.getAttribute('aria-label');
            busy(button, async () => { const next = await loadAgenda(button.dataset.month); if (!el.isConnected) return; agenda = next; drawAgenda(side ? `#agenda [data-month][aria-label="${CSS.escape(side)}"]` : '#agenda [data-month]'); });
        } else if (button.matches('[data-day]')) {
            const day = button.dataset.day;
            agenda.selected = day && day !== agenda.selected ? day : null;
            drawAgenda(day ? `#agenda [data-day="${day}"]` : '#agenda [data-month]');
        }
    });
}
