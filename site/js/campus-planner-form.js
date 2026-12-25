// Ventana para agregar o cambiar algo propio en el calendario del campus. En computadora sale al lado del día, con el cursor en
// el título: se escribe y Enter guarda. En el teléfono es una hoja que sube desde abajo. «Más opciones» abre el resto de los datos.
import { tr, esc } from './ui.js';
import { ask, askUnsaved } from './ask.js';
import { shake } from './feel.js';
import { addEntry, editEntry, deleteEntry, finishEntry, findEntry } from './campus-planner.js';
import { ENTRY_KINDS, COLORS, KIND_COLOR, MAX_TITLE, MAX_TEXT, isDone } from './planner-rules.js';
import { KINDS, sign, fullDay } from './campus-calendar-views.js';

let hooks = null; // { toast, courses: () => [[id, título]], draft(datos | null), back(día, clave) }
let open = null; // lo que se está escribiendo: { box, form, entry, date, first, colorChosen, anchor, key }
let lastKind = 'note'; // se recuerda mientras la página está abierta: quien agrega varios pendientes no lo elige cada vez
export const setupPlannerForm = (shared) => { hooks = shared; };
export const formOpen = () => Boolean(open);

const sheet = () => matchMedia('(max-width: 700px)').matches;
const COLOR_NAMES = { sand: ['Arena', 'Sand'], sage: ['Salvia', 'Sage'], lilac: ['Lila', 'Lilac'], sky: ['Cielo', 'Sky'], coral: ['Coral', 'Coral'], lime: ['Lima', 'Lime'] };
const PLACEHOLDER = { note: () => tr('Escribe tu nota', 'Write your note'), event: () => tr('¿Qué evento es?', 'What is the event?'), todo: () => tr('¿Qué tienes que hacer?', 'What do you need to do?') };

export const problemText = (code) => ({
    full: tr('Tu calendario ya no tiene espacio. Borra algo que no uses y vuelve a intentarlo.', 'Your calendar is full. Delete something you no longer use and try again.'),
    blocked: tr('Este navegador no pudo guardarlo. Revisa que permita guardar datos del sitio.', 'This browser could not save it. Check that it allows site data.')
}[code] ?? tr('Escribe un título.', 'Write a title.'));
// Con «Deshacer»: lo que se hace en el calendario se puede devolver con un clic (o con Ctrl + Z).
export const tell = (text) => hooks.toast(`${esc(text)} <button class="cal-undo" type="button" data-cal-undo>${tr('Deshacer', 'Undo')}</button>`, { tone: 'done', key: 'calendar', seconds: 9 });

// ── Lo que se repite: ¿solo este día? ──
export async function askScope(entry, date, { remove = false } = {}) {
    if (!entry.repeat) return 'all';
    const [title, text] = remove ? [tr(`¿Borrar «${entry.title}»?`, `Delete “${entry.title}”?`), tr('Se repite. Elige qué días borrar.', 'It repeats. Choose which days to delete.')]
        : [tr(`¿Cambiar «${entry.title}»?`, `Change “${entry.title}”?`), tr('Se repite. Elige a qué días se aplica.', 'It repeats. Choose which days this applies to.')];
    return ask({
        icon: remove ? 'delete' : 'question', title, text, options: [
            { value: 'all', label: tr('Todos los días', 'Every day'), tone: remove ? 'danger' : 'quiet' },
            ...(date > entry.date ? [{ value: 'next', label: tr('Este y los que siguen', 'This and following'), tone: remove ? 'danger' : 'quiet' }] : []),
            { value: 'one', label: tr('Solo este día', 'Only this day'), tone: remove ? 'danger' : 'primary' }
        ]
    });
}
export async function removeOwn(id, date) {
    const entry = findEntry(id);
    const scope = entry && await askScope(entry, date, { remove: true });
    if (!scope) return false;
    const problem = deleteEntry(id, date, scope);
    if (problem) hooks.toast(problemText(problem), { tone: 'error' }); else tell(tr(`Se borró «${entry.title}».`, `“${entry.title}” deleted.`));
    return !problem;
}
export function markOwn(id, date, done) {
    const entry = findEntry(id);
    if (!entry) return;
    const problem = finishEntry(id, date, done);
    if (problem) hooks.toast(problemText(problem), { tone: 'error' }); else tell(done ? tr(`Hecho: ${entry.title}`, `Done: ${entry.title}`) : tr(`Otra vez pendiente: ${entry.title}`, `Back on your list: ${entry.title}`));
}
export async function moveOwn(id, date, to) {
    const entry = findEntry(id);
    if (!entry || date === to) return false;
    const scope = await askScope(entry, date);
    if (!scope) return false;
    const problem = editEntry(id, date, { date: to }, scope);
    if (problem) hooks.toast(problemText(problem), { tone: 'error' }); else tell(tr(`«${entry.title}» pasó al ${fullDay(to).toLowerCase()}.`, `“${entry.title}” moved to ${fullDay(to)}.`));
    return !problem;
}

// ── Ventana al lado de algo ── se acomoda donde quepa sin salirse de lo que se ve.
export function placeBox(box, anchor) {
    if (!anchor?.isConnected) return;
    const [at, size] = [anchor.getBoundingClientRect(), box.getBoundingClientRect()];
    const top = (document.querySelector('.campus-top')?.getBoundingClientRect().bottom ?? 0) + 8;
    const [width, height] = [document.documentElement.clientWidth, innerHeight];
    const right = at.right + 8 + size.width <= width - 12;
    const left = right ? at.right + 8 : at.left - 8 - size.width >= 12 ? at.left - 8 - size.width : Math.max(12, Math.min(at.left, width - 12 - size.width));
    const beside = right || at.left - 8 - size.width >= 12;
    const y = beside ? at.top : at.bottom + 8 + size.height <= height - 12 ? at.bottom + 8 : at.top - 8 - size.height;
    box.style.left = `${left + scrollX}px`;
    box.style.top = `${Math.max(top, Math.min(y, height - 12 - size.height)) + scrollY}px`;
}

// Se pone primero a la vista: al abrirse toma el cursor, y desde el final de la página la haría saltar.
export function showBeside(box, anchor) {
    box.style.left = `${scrollX}px`;
    box.style.top = `${scrollY + 80}px`;
    box.show();
    placeBox(box, anchor);
}

const values = () => { const data = new FormData(open.form); return Object.fromEntries(['kind', 'title', 'date', 'time', 'end', 'repeat', 'until', 'course', 'color', 'text'].map((name) => [name, String(data.get(name) ?? '').trim()])); };
const changed = () => JSON.stringify(values()) !== open.first;
export const formDirty = () => Boolean(open) && changed() && Boolean(values().title || values().text);

function template({ entry, date, kind }, full) {
    const own = entry ?? { kind, color: KIND_COLOR[kind] };
    const courses = hooks.courses();
    if (own.course && !courses.some(([id]) => id === own.course)) courses.push([own.course, tr('Curso no disponible por ahora', 'Course not available right now')]);
    const option = (value, label, current) => `<option value="${esc(value)}"${value === (current ?? '') ? ' selected' : ''}>${esc(label)}</option>`;
    return `<form novalidate${full ? ' data-full' : ''}${own.time ? ' data-timed' : ''}>
        <header><h2 id="cal-editor-title">${entry ? tr('Editar', 'Edit') : fullDay(date)}</h2><button class="campus-icon-btn" type="button" data-form-close aria-label="${tr('Cerrar', 'Close')}">${sign('close')}</button></header>
        <div class="cal-form-body">
            <fieldset class="cal-kinds"><legend class="sr-only">${tr('Tipo', 'Type')}</legend>${ENTRY_KINDS.map((value) => `<label><input type="radio" name="kind" value="${value}"${value === own.kind ? ' checked' : ''}><span>${sign(KINDS[value][0])} ${KINDS[value][1]()}</span></label>`).join('')}</fieldset>
            <label class="cal-field"><span class="sr-only">${tr('Título', 'Title')}</span><input class="cal-title-input" name="title" maxlength="${MAX_TITLE}" autocomplete="off" enterkeyhint="done" value="${esc(own.title ?? '')}" placeholder="${PLACEHOLDER[own.kind]()}" aria-describedby="cal-form-problem"></label>
            <div class="cal-when"><label class="cal-field is-more">${tr('Día', 'Day')}<input type="date" name="date" value="${date}" required></label>
                <button class="campus-link-btn" type="button" data-form-time>${sign('clock')} ${tr('Poner hora', 'Add time')}</button>
                <label class="cal-field is-time">${tr('Empieza', 'Starts')}<input type="time" name="time" value="${own.time ?? ''}"></label>
                <label class="cal-field is-time">${tr('Termina', 'Ends')}<input type="time" name="end" value="${own.end ?? ''}"></label></div>
            <div class="cal-form-more">
                <div class="cal-pair"><label class="cal-field">${tr('Se repite', 'Repeats')}<select name="repeat">${option('', tr('No se repite', 'Does not repeat'), own.repeat)}${option('week', tr('Cada semana', 'Every week'), own.repeat)}${option('month', tr('Cada mes', 'Every month'), own.repeat)}</select></label>
                    <label class="cal-field is-until"${own.repeat ? '' : ' hidden'}>${tr('Hasta (opcional)', 'Until (optional)')}<input type="date" name="until" value="${own.until ?? ''}" min="${date}"></label></div>
                ${courses.length ? `<label class="cal-field">${tr('Curso (opcional)', 'Course (optional)')}<select name="course">${option('', tr('Ninguno', 'None'), own.course)}${courses.map(([id, title]) => option(id, title, own.course)).join('')}</select></label>` : ''}
                <fieldset class="cal-colors"><legend>${tr('Color', 'Color')}</legend><div>${COLORS.map((value) => `<label title="${tr(...COLOR_NAMES[value])}"><input type="radio" name="color" value="${value}"${value === own.color ? ' checked' : ''}><span data-tone="${value}"><span class="sr-only">${tr(...COLOR_NAMES[value])}</span></span></label>`).join('')}</div></fieldset>
                <label class="cal-field">${tr('Detalle (opcional)', 'Details (optional)')}<textarea name="text" rows="3" maxlength="${MAX_TEXT}">${esc(own.text ?? '')}</textarea></label>
            </div>
            <p class="cal-form-problem" id="cal-form-problem" role="alert"></p>
        </div>
        <footer>${entry ? `<button class="campus-link-btn is-danger" type="button" data-form-remove>${sign('trash')} ${tr('Borrar', 'Delete')}</button>${entry.kind === 'todo' ? `<button class="campus-link-btn" type="button" data-form-done>${sign('check')} ${isDone(entry, date) ? tr('Marcar pendiente', 'Mark as not done') : tr('Marcar hecho', 'Mark as done')}</button>` : ''}`
        : `<button class="campus-link-btn is-options" type="button" data-form-more>${tr('Más opciones', 'More options')}</button>`}<button class="btn btn-primary btn-small" type="submit">${tr('Guardar', 'Save')}</button></footer></form>`;
}

// `id`: lo que se edita (sin él, algo nuevo). `date`: el día. `anchor`: junto a qué sale. `key`: a dónde vuelve el cursor al cerrar.
export async function openForm({ id = '', date, anchor = null, key = '', full = false }) {
    if (open && !await closeForm()) return;
    const entry = id ? findEntry(id) : null;
    if (id && !entry) return;
    const box = document.createElement('dialog');
    const modal = sheet();
    box.className = `cal-box cal-editor${modal ? ' is-sheet' : ''}`;
    box.setAttribute('aria-labelledby', 'cal-editor-title');
    box.innerHTML = template({ entry, date, kind: lastKind }, full || Boolean(entry));
    document.body.append(box);
    open = { box, form: box.querySelector('form'), entry, date, anchor, key, colorChosen: Boolean(entry), modal };
    open.first = JSON.stringify(values());
    const mine = open;
    box.addEventListener('cancel', (event) => { event.preventDefault(); closeForm(); });
    box.addEventListener('click', onClick);
    box.addEventListener('keydown', (event) => {
        event.stopPropagation(); // los atajos de la página no funcionan mientras se escribe
        if (event.key === 'Escape' && !modal) { event.preventDefault(); closeForm(); }
        // Enter en el título guarda; en el detalle, un renglón nuevo (Ctrl + Enter guarda).
        if (event.key === 'Enter' && event.target.name === 'text' && (event.ctrlKey || event.metaKey)) open.form.requestSubmit();
    });
    open.form.addEventListener('input', onInput);
    open.form.addEventListener('submit', (event) => { event.preventDefault(); save(); });
    if (modal) box.showModal(); else showBeside(box, anchor);
    const title = open.form.elements.title;
    title.focus({ preventScroll: true });
    if (!entry) hooks.draft({ ...values(), date });
    // Un clic afuera: lo que ya tiene título se guarda (se puede deshacer); lo vacío se cierra.
    if (!modal) setTimeout(() => { if (open === mine) { mine.outside = (event) => { if (!event.target.closest?.('.cal-box, dialog.ask, .toast-stack, .campus-toasts')) closeForm({ keep: true, focus: false }); }; document.addEventListener('pointerdown', mine.outside, true); } }, 0);
}

function finish(focus = true, date = open.date) {
    const { box, outside, key } = open;
    if (outside) document.removeEventListener('pointerdown', outside, true);
    open = null;
    box.close();
    box.remove();
    hooks.draft(null);
    if (focus) hooks.back(date, key);
    return true;
}
// Verdadero si quedó cerrada. `keep`: guardar lo que ya tiene título en vez de preguntar.
let closing = null;
export function closeForm({ keep = false, focus = true } = {}) {
    closing ??= (async () => {
        if (!open) return true;
        const { title } = values();
        if (!changed()) return finish(focus);
        const details = open.form.hasAttribute('data-full');
        if (keep && title && !open.entry?.repeat) return save({ focus });
        if (!open.entry && (!details || !(title || values().text))) return finish(focus);
        const answer = await askUnsaved({ text: tr('Cambiaste algo y todavía no lo guardas.', 'You changed something and have not saved it yet.'), save: true, closing: true }, tr);
        if (answer === 'leave') return finish(focus);
        return answer === 'save' ? save({ focus }) : false;
    })().finally(() => { closing = null; });
    return closing;
}

function problem(text, field) {
    open.form.querySelector('.cal-form-problem').textContent = text;
    for (const input of open.form.elements) if (input.name) input.toggleAttribute('data-wrong', input.name === field);
    if (field) { if (['time', 'end'].includes(field)) open.form.dataset.timed = ''; open.form.elements[field].focus(); shake(open.form.elements[field]); }
    return false;
}
async function save({ focus = true } = {}) {
    const mine = open;
    const data = values();
    if (!data.title) return problem(tr('Escribe un título para guardarlo.', 'Write a title to save it.'), 'title');
    if (!data.date) return problem(tr('Elige un día.', 'Choose a day.'), 'date');
    if (data.end && !data.time) return problem(tr('Pon también a qué hora empieza.', 'Add the start time too.'), 'time');
    if (data.end && data.end <= data.time) return problem(tr('La hora en que termina va después de la hora en que empieza.', 'The end time must be after the start time.'), 'end');
    if (data.repeat && data.until && data.until < data.date) return problem(tr('El último día va después del primero.', 'The last day must be after the first.'), 'until');
    if (!data.repeat) data.until = '';
    if (mine.entry && !changed()) return finish(focus);
    let failed;
    if (mine.entry) {
        const scope = await askScope(mine.entry, mine.date);
        if (!scope || open !== mine) return false;
        failed = editEntry(mine.entry.id, mine.date, data, scope);
    } else {
        failed = addEntry(data).problem;
        lastKind = data.kind;
    }
    if (failed) return problem(problemText(failed));
    finish(focus, data.date);
    const where = fullDay(data.date);
    tell(mine.entry ? tr('Cambios guardados.', 'Changes saved.') : tr(`Agregado el ${where.toLowerCase()}.`, `Added to ${where}.`));
    return true;
}

function onInput({ target }) {
    const { form } = open;
    if (target.name === 'kind') {
        form.elements.title.placeholder = PLACEHOLDER[target.value]();
        if (!open.colorChosen) form.elements.color.value = KIND_COLOR[target.value];
        lastKind = target.value;
    }
    if (target.name === 'color') open.colorChosen = true;
    if (target.name === 'repeat') form.querySelector('.is-until').hidden = !target.value;
    if (target.name === 'date' && target.value) form.elements.until.min = target.value;
    form.querySelector('.cal-form-problem').textContent = '';
    target.removeAttribute('data-wrong');
    if (!open.entry) hooks.draft(values());
}
async function onClick(event) {
    const { form, entry, date, box, anchor, modal } = open;
    if (modal && event.target === box) { closeForm(); return; } // tocar afuera de la hoja
    const button = event.target.closest('button');
    if (!button || button.type === 'submit') return;
    if (button.matches('[data-form-close]')) closeForm();
    if (button.matches('[data-form-time]')) { form.dataset.timed = ''; form.elements.time.focus(); }
    if (button.matches('[data-form-more]')) { form.dataset.full = ''; form.elements.date.focus(); }
    if (!modal && open) placeBox(box, anchor);
    if (button.matches('[data-form-remove]') && await removeOwn(entry.id, date) && open) finish(true);
    if (button.matches('[data-form-done]')) { finish(true); markOwn(entry.id, date, !isDone(findEntry(entry.id), date)); }
}
