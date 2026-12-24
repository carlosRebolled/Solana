// Presencia del equipo en el chat. Corre en todo el panel mientras la pestaña está a la vista: cada 30 s le dice al
// servidor si esta persona está disponible y trae cuántas conversaciones esperan respuesta (menú y título de la pestaña).
import { session } from '../core/state.js';
import { sessionEnded } from '../core/events.js';
import { esc } from '../core/format.js';
import { tr } from '../core/language.js';
import { showToast } from '../../js/toasts.js';
import { Chats } from '../models/chat.js';

const EVERY = 30_000;
// Lo que se escribe en cada conversación (chat.js) dura lo que la pestaña. Se borra desde aquí al cerrar la sesión, aunque esa sección no se haya abierto.
export const WRITTEN = 'solara-panel-chat';
export const forgetWritten = () => { try { sessionStorage.removeItem(WRITTEN); } catch { /* sin almacenamiento */ } };
let timer = null;
let onCount = null; // null = nadie entró al panel
let waiting = null; // todavía no se sabe
let viewing = null; // conversación que está a la vista: sus mensajes no se avisan

// Lo que se recuerda es de cada cuenta y vale para todas las pestañas de este navegador.
const key = (name) => `solara-chat-${name}:${session.me?.id}`;
const remember = (name, value) => { try { localStorage.setItem(key(name), value); } catch { /* sin almacenamiento */ } };
const recall = (name) => { try { return localStorage.getItem(key(name)); } catch { return null; } };

export const isAvailable = () => recall('available') !== '0';
export async function setAvailable(available) {
    const answer = await Chats.presence(available); // si no se pudo avisar, queda como estaba
    remember('available', available ? '1' : '0');
    hear(answer);
}
export const setViewing = (chatId) => { viewing = chatId; };

// «(2) Chat | Solara Admin».
export const withCount = (title) => `${waiting ? `(${waiting}) ` : ''}${title.replace(/^\(\d+\) /, '')}`;
export function setWaiting(total) {
    if (!onCount || total === waiting) return;
    waiting = total;
    document.title = withCount(document.title);
    onCount(total);
}

function hear({ waiting: total, latest }) {
    if (!onCount) return;
    setWaiting(total);
    // La primera vez no se avisa lo que ya estaba: lo dice el número del menú.
    const known = recall('latest');
    if (!latest) { if (known === null) remember('latest', 0); return; }
    if (known !== null && latest.message <= Number(known)) return;
    remember('latest', latest.message);
    // En la sección del chat la lista ya se actualiza sola: el aviso taparía lo que se está leyendo.
    if (known === null || latest.id === viewing || /^#\/chat\b/.test(location.hash)) return;
    showToast(document.getElementById('adm-toasts'), {
        title: tr(`Mensaje nuevo de ${esc(latest.name)}`, `New message from ${esc(latest.name)}`), html: `<a href="#/chat/${encodeURIComponent(latest.id)}">${tr('Abrir la conversación', 'Open the conversation')}</a>`,
        tone: 'bell', key: `chat-${latest.id}`, seconds: 10, className: 'adm-toast', closeLabel: tr('Cerrar aviso', 'Dismiss')
    });
}

async function beat() {
    clearTimeout(timer);
    if (!onCount || document.hidden) return;
    try { hear(await Chats.presence(isAvailable())); } catch (error) {
        // La sesión venció o se cerró desde otro equipo: los datos no quedan a la vista. Lo escrito espera a que se vuelva a entrar.
        if (error.status === 401) return sessionEnded();
        // Sin conexión no se dice nada: lo dice la pantalla en la que se esté trabajando, y se intenta en la próxima vuelta.
    }
    clearTimeout(timer);
    if (onCount) timer = setTimeout(beat, EVERY);
}

export function startPresence(count) {
    onCount = count;
    beat();
}
export function stopPresence() {
    onCount = null;
    waiting = null;
    clearTimeout(timer);
}

if (globalThis.document?.addEventListener) {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) beat(); });
    Chats.onOtherTab(() => { if (onCount && !document.hidden) beat(); });
}
