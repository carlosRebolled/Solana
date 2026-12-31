// Libreta de cada clase (textarea[data-note] en el aula, en lesson.html y en «Mis notas»). Guarda mientras se
// escribe, no deja nada sin guardar al salir y dice la verdad sobre dónde quedó la nota ([data-note-status]):
// en la demostración, en este navegador; con servidor, en la cuenta (backend.js avisa cómo va el envío).
// Si la misma libreta cambia en otra pestaña o en otro dispositivo, lo nuevo aparece aquí aunque se esté escribiendo:
// se agrega al final, sin mover el cursor. Si no se mostrara, la siguiente letra lo borraría al guardar.
import { backend } from './data.js';
import { tr, esc } from './ui.js';
import { store, onLeave } from './campus-activity.js';
import { signInLink } from './lesson-content.js';
import { mergeText } from './merge-text.js';

const notesKey = 'solara-demo-notes';
const readNotes = () => store.read(notesKey, {});
// Cada clase tiene su nota. La de la clase 1 usa la clave del curso: ahí sigue lo que se escribió cuando había una sola por curso.
export const noteKey = (course, index) => (index > 0 ? `${course}:${index}` : course);

let waiting = null; // libreta con cambios que todavía no se guardan
let composing = null; // libreta con una palabra a medio componer (teclado del celular, tildes): no se le toca el texto
// Lo último que cada libreta tenía en común con lo guardado: así se sabe qué se escribió aquí y qué llegó de otro lado.
const common = new WeakMap();
const commonText = (area) => common.get(area) ?? area.defaultValue;
const storedText = (notes, area) => (notes[area.dataset.note] ?? '').replace(/\r\n?/g, '\n');

function show(area, text) {
    if (area.value !== text) {
        const { selectionStart, selectionEnd, scrollTop } = area;
        area.value = text;
        if (area === document.activeElement) { area.setSelectionRange(selectionStart, selectionEnd); area.scrollTop = scrollTop; }
    }
    common.set(area, area.value);
}

let timer;
let sync = {}; // último aviso de `solara:sync`: { state, message }

// campus-sync.js anota lo que la cuenta todavía no confirmó. Se mira la anotación de las notas, y no solo el último
// aviso, porque ese puede hablar de otra cosa (el minuto del video, por ejemplo).
const unsent = () => { try { return localStorage.getItem(`solara-unsent:${notesKey}`) !== null; } catch { return false; } };

function statusText(saved) {
    if (saved === false) return tr('No se pudo guardar la nota.', 'The note could not be saved.');
    if (!backend) return saved ? tr('Nota guardada en este navegador.', 'Note saved in this browser.') : tr('Se guardan mientras escribes, solo en este navegador.', 'They save as you type, only in this browser.');
    if (saved && !unsent()) return tr('Guardada en tu cuenta.', 'Saved to your account.');
    if (sync.state === 'rejected' && unsent()) return `${esc(sync.message ?? '')} ${tr('La nota sigue guardada en este navegador.', 'The note is still saved in this browser.')}`.trim();
    if (sync.state === 'expired') return `${saved ? tr('Tu sesión venció: la nota quedó guardada en este navegador.', 'Your session expired: the note was saved in this browser.') : tr('Tu sesión venció.', 'Your session expired.')} ${signInLink()}`;
    if (sync.state === 'offline') return saved ? tr('Sin conexión: guardada en este navegador; se enviará al volver.', 'Offline: saved in this browser; it will be sent when you are back online.') : tr('Sin conexión: lo que escribas se guarda en este navegador y se enviará al volver.', 'Offline: what you write is saved in this browser and will be sent when you are back online.');
    return saved ? tr('Guardada en este navegador; enviando a tu cuenta…', 'Saved in this browser; sending it to your account…') : tr('Se guarda en tu cuenta mientras escribes.', 'It saves to your account as you type.');
}

// Texto de una libreta que todavía no se ha tocado.
export const noteHint = () => statusText();

// Pone al día los textos de estado que ya dicen algo (en «Mis notas» empiezan vacíos).
export function paintNoteStatus() {
    for (const status of document.querySelectorAll('[data-note-status]')) {
        const { saved } = status.dataset;
        if (!saved && !status.textContent.trim()) continue;
        const html = statusText(saved && saved === 'true');
        // Es una región aria-live: si el texto es el mismo no se toca, para no repetirlo.
        if (status.innerHTML !== html) status.innerHTML = html;
    }
}

// Guarda ya lo que esperaba los 400 ms. Si no se pudo, sigue pendiente y se vuelve a intentar.
export function saveWaitingNote() {
    clearTimeout(timer);
    if (!waiting) return;
    const area = waiting;
    const course = area.dataset.note;
    const notes = readNotes();
    const [before, stored] = [commonText(area), storedText(notes, area)];
    const text = stored === before ? area.value : area.value === before ? stored : mergeText(before, area.value, stored);
    if (text.trim()) notes[course] = text; else delete notes[course];
    const saved = store.write(notesKey, notes);
    if (saved) {
        waiting = null;
        if (area === composing) common.set(area, area.value); else show(area, text);
    }
    if (sync.state === 'rejected') sync = {}; // cambió: se vuelve a enviar
    const status = document.querySelector(`[data-note-status="${course}"]`);
    if (status) status.dataset.saved = String(saved);
    paintNoteStatus();
}

// Muestra lo guardado en otra pestaña o en otro dispositivo. En la libreta donde se está escribiendo queda lo de los dos.
export function refreshNotes() {
    const notes = readNotes();
    for (const area of document.querySelectorAll('textarea[data-note]')) {
        const stored = storedText(notes, area);
        if (stored === commonText(area) || area === composing) continue;
        if (area === waiting) saveWaitingNote();
        else if (area.value === commonText(area)) show(area, stored);
    }
}

document.addEventListener('input', (event) => {
    const area = event.target.closest('textarea[data-note]');
    if (!area) return;
    if (waiting && waiting !== area) saveWaitingNote();
    waiting = area;
    clearTimeout(timer);
    timer = setTimeout(saveWaitingNote, 400);
});
document.addEventListener('compositionstart', (event) => { composing = event.target.closest('textarea[data-note]'); });
document.addEventListener('compositionend', () => { composing = null; refreshNotes(); });
document.addEventListener('focusout', (event) => {
    if (!event.target.closest('textarea[data-note]')) return;
    composing = null;
    saveWaitingNote();
    refreshNotes();
});
onLeave(saveWaitingNote);

addEventListener('storage', ({ key }) => { if (key === notesKey) refreshNotes(); });
addEventListener('solara:state', refreshNotes);
addEventListener('solara:sync', (event) => { sync = event.detail ?? {}; paintNoteStatus(); });
