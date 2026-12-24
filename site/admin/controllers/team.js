// Trabajo en equipo, compartido por varias secciones: la ventana de una tarea, las notas de algo, pasar a la administración y el
// número del menú. La sección «Agenda del equipo» está en tasks.js.
import { can, session } from '../core/state.js';
import { esc } from '../core/format.js';
import { tr, inLang } from '../core/language.js';
import { busy, closeDialog, confirmAction, dialog, fail, forgetChanges, submitForm, toast, trackForms } from '../core/ui.js';
import { Courses } from '../models/catalog.js';
import { Posts } from '../models/blog.js';
import { Desk, Handoffs, Notes, Tasks } from '../models/team.js';
import { deskPanel, handBackForm, passForm, taskForm, taskView, teamCards } from '../views/team.js';

// ---------- Número del menú ----------

// Cuántas tareas tiene esta persona. Quien las cambia lo avisa; app.js escribe el número.
let onCount = null;
export const countTasks = (total) => onCount?.(total);
export async function watchTasks(listener) {
    onCount = listener;
    if (can('team')) await Desk.get().then(({ open }) => countTasks(open), () => { /* sin el número, el menú funciona igual */ });
}
const recount = () => watchTasks(onCount);

// ---------- Un pendiente ----------

const listOrNone = (permission, ask) => (can(permission) ? ask().catch(() => []) : []);

// Abre una tarea para editarla, o para leerla si es de otra persona. Sin `task`, una nueva. `fixed`: de qué es ({ type, id, title }).
// `onSaved` recibe la tarea (o null si se borró).
export async function openTask({ task = null, fixed = null, onSaved = () => {} } = {}) {
    if (task && !task.canChange) {
        const box = dialog(taskView(task));
        box.querySelector('[data-task-toggle]').addEventListener('click', ({ currentTarget }) => busy(currentTarget, async () => { const saved = await finish(task, !task.done_at); await closeDialog(); onSaved(saved); }));
        for (const link of box.querySelectorAll('a.team-link')) link.addEventListener('click', () => closeDialog());
        return;
    }
    const [{ team }, courses, posts] = await Promise.all([Tasks.list(), ...(fixed ? [[], []] : [listOrNone('catalog', Courses.all), listOrNone('blog', Posts.all)])]);
    const named = (list) => list.map((item) => [item.id, inLang(item)]);
    const box = dialog(taskForm(task, { team, fixed, me: session.me.id, links: fixed ? null : { courses: named(courses), posts: named(posts) } }), {
        onSubmit: async ({ link, ...data }) => {
            const [, type, id] = /^(\w+):(.+)$/.exec(link ?? '') ?? [];
            const saved = await Tasks.save(task, { ...data, link: fixed ? { type: fixed.type, id: fixed.id } : type ? { type, id } : null });
            toast(task ? tr('Pendiente guardado.', 'To-do saved.') : saved.assignee && !saved.forMe ? tr(`Pendiente creado para ${saved.assignee.name}.`, `To-do created for ${saved.assignee.name}.`) : tr('Pendiente creado.', 'To-do created.'));
            recount();
            onSaved(saved);
        }
    });
    box.querySelector('[data-task-remove]')?.addEventListener('click', async ({ currentTarget }) => {
        if (!(await confirmAction(tr('Se borrará para todo el equipo. Si ya está listo, es mejor marcarlo como hecho.', 'It will be deleted for the whole team. If it’s finished, mark it as done instead.'), { label: tr('Borrar pendiente', 'Delete to-do'), title: tr('¿Borrar el pendiente?', 'Delete the to-do?') }))) return;
        await busy(currentTarget, async () => {
            await Tasks.remove(task.id);
            forgetChanges();
            await closeDialog();
            toast(tr('Pendiente borrado.', 'To-do deleted.'));
            recount();
            onSaved(null);
        });
    });
}

async function finish(task, done) {
    const saved = await Tasks.finish(task.id, done);
    toast(done ? tr(`Hecho: «${task.title}».`, `Done: “${task.title}”.`) : tr(`Abierto otra vez: «${task.title}».`, `Reopened: “${task.title}”.`));
    recount();
    return saved;
}

// Marca y abre las tareas que se ven dentro de `root`. `find` busca una por su id; `changed` la vuelve a dibujar.
export function bindTasks(root, { find, changed }) {
    root.addEventListener('click', (event) => {
        const button = event.target.closest('[data-task-done], [data-task-open]');
        const task = button && find(button.dataset.taskDone ?? button.dataset.taskOpen);
        if (!task) return;
        if (button.matches('[data-task-open]')) return busy(button, () => openTask({ task, onSaved: changed }));
        // El renglón responde al momento; si no se pudo guardar, vuelve a como estaba.
        const done = !task.done_at;
        const row = button.closest('.team-task');
        const mark = (value) => { button.setAttribute('aria-checked', String(value)); row.classList.toggle('is-done', value); };
        mark(done);
        return busy(button, async () => {
            const saved = await finish(task, done).catch((error) => { mark(!done); throw error; });
            changed(saved);
        });
    });
}

// ---------- Notas y tareas de algo ----------

// Dibuja en `root` lo que el equipo tiene anotado sobre `target` ({ type, id, name, title }) y atiende sus botones. `onChange` recibe lo nuevo. Devuelve { draw, desk }.
export function mountDesk(root, target, desk, { onChange = () => {} } = {}) {
    const state = { desk };
    // Lo que se esté escribiendo en la nota no se pierde al dibujar otra vez.
    const draw = (next = state.desk) => {
        const written = root.querySelector('.team-note-form textarea')?.value ?? '';
        const writing = root.querySelector('.team-note-form')?.contains(document.activeElement);
        state.desk = next;
        root.innerHTML = deskPanel(next, { target });
        trackForms(root);
        const field = root.querySelector('.team-note-form textarea');
        field.value = written;
        if (writing) field.focus({ preventScroll: true });
    };
    const apply = (next) => { draw(next); onChange(next); };
    const reload = () => Notes.of(target.type, target.id).then((next) => { if (root.isConnected) apply(next); }, fail);
    draw();
    root.addEventListener('submit', async (event) => {
        if (!event.target.matches('.team-note-form')) return;
        event.preventDefault();
        event.stopPropagation();
        const form = event.target;
        let next = null;
        if (!(await submitForm(form, async ({ note }) => { next = await Notes.add(target.type, target.id, note); }))) return;
        form.elements.note.value = '';
        apply(next);
    });
    // Enter la agrega; con Mayús baja de línea, como en el chat.
    root.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229 || !event.target.matches('.team-note-form textarea')) return;
        event.preventDefault();
        event.target.form.requestSubmit();
    });
    root.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (button?.matches('[data-task-new]')) return busy(button, () => openTask({ fixed: { type: target.type, id: target.id, title: target.title ?? target.name, title_en: target.title ?? target.name }, onSaved: reload }));
        if (!button?.matches('[data-note-remove]') || !(await confirmAction(tr('Se borrará para todo el equipo. No se puede deshacer.', 'It will be deleted for the whole team. This can’t be undone.'), { label: tr('Borrar nota', 'Delete note'), title: tr('¿Borrar la nota?', 'Delete the note?') }))) return;
        await busy(button, async () => { apply(await Notes.remove(button.dataset.noteRemove)); });
    });
    bindTasks(root, { find: (id) => state.desk.tasks.find((task) => task.id === id), changed: reload });
    return { draw, desk: () => state.desk };
}

// Las trae primero: un curso o un artículo no las lleva consigo.
export async function loadDesk(root, target, options) {
    const desk = await Notes.of(target.type, target.id).catch((error) => { if (error.status === 401) fail(error); return null; });
    if (!root.isConnected) return null;
    if (desk) return mountDesk(root, target, desk, options);
    root.innerHTML = `<p class="adm-muted">${tr('No se pudieron traer las notas. Vuelve a cargar la página.', 'The notes couldn’t be loaded. Reload the page.')}</p>`;
    return null;
}

// En una ventana, para lo que no tiene página propia. `changed`: al cerrarla, si cambió cuántas notas tiene.
export function openDesk(button, target, changed) {
    return busy(button, async () => {
        const desk = await Notes.of(target.type, target.id);
        const before = desk.notes.length;
        let after = before;
        const box = dialog(`<div class="adm-dialog-body"><h2>${esc(target.name)}</h2><div data-desk-slot></div><div class="adm-form-foot"><button class="adm-btn ghost" type="button" data-close>${tr('Cerrar', 'Close')}</button></div></div>`, { onClose: () => { if (after !== before) changed(); } });
        mountDesk(box.querySelector('[data-desk-slot]'), target, desk, { onChange: (next) => { after = next.notes.length; } });
    });
}

// ---------- Pasar a la administración ----------

// Las dos ventanas llaman a `done` con la respuesta del servidor.
export const passOn = (target, done) => dialog(passForm(target), {
    onSubmit: async ({ reason, note }) => {
        if (!reason) throw Object.assign(new Error(tr('Elige por qué lo pasas.', 'Choose why you’re passing it on.')), { details: { field: 'reason' } });
        const answer = await Handoffs.pass(target.type, target.id, { reason, note });
        toast(tr('Listo: la administración lo ve en su inicio, con tu motivo.', 'Done: administrators see it in their overview, with your reason.'));
        done(answer);
    }
});
export const handBack = (target, handoff, done) => dialog(handBackForm({ ...target, handoff }), {
    onSubmit: async ({ answer, done: resolved = false }) => {
        const sent = await Handoffs.settle(target.type, target.id, { answer, done: resolved });
        toast(handoff?.from ? tr(`Devuelto a ${handoff.from}.`, `Handed back to ${handoff.from}.`) : tr('Devuelto al equipo.', 'Handed back to the team.'));
        done(sent, resolved);
    }
});

// ---------- Tarjetas del inicio ----------

// Atiende las tarjetas de teamCards dentro de `el`: marcar una tarea y «Entendido» las vuelven a dibujar.
export function bindTeamCards(el, first) {
    const box = el.querySelector('#team-cards');
    if (!box) return;
    let desk = first;
    countTasks(desk.open);
    const reload = () => Desk.get().then((next) => { desk = next; if (box.isConnected) box.innerHTML = teamCards(next); }, fail);
    bindTasks(box, { find: (id) => desk.tasks.find((task) => task.id === id), changed: reload });
    box.addEventListener('click', (event) => { const button = event.target.closest('[data-seen]'); if (button) busy(button, async () => { await Handoffs.seen(button.dataset.seen); await reload(); }); });
}
