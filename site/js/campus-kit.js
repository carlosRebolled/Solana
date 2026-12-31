// Lo que comparten las secciones de calendario, historial, materiales y sesiones del campus: fechas y cantidades escritas en
// el idioma de la página, y el nombre que va en los documentos.
import { tr, t } from './ui.js';
import { account, backend, demoAccount } from './data.js';
import { displayName } from './profile.js';
import { purchases } from './entitlements.js';
import { plateState } from './campus-plate.js';
import { working } from './feel.js';

export const locale = () => tr('es-CR', 'en-US');
export const atNoon = (key) => new Date(`${key}T12:00`);
// `value`: un día («2026-12-23») o un momento completo.
export const day = (value, options = { dateStyle: 'long' }) => new Intl.DateTimeFormat(locale(), options).format(value instanceof Date ? value : /^\d{4}-\d\d-\d\d$/.test(value) ? atNoon(value) : new Date(value));
export const capital = (text) => text[0].toUpperCase() + text.slice(1);
export const count = (n, es, esMany, en, enMany) => `${n} ${n === 1 ? tr(es, en) : tr(esMany, enMany)}`;
export const addDays = (key, days) => { const date = atNoon(key); date.setDate(date.getDate() + days); return date; };

// Duración de los videos: «24 s», «45 min», «3 h 20 min».
export function hours(seconds) {
    if (seconds < 60) return `${Math.round(seconds)} s`;
    const minutes = Math.round(seconds / 60);
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

// El mismo nombre que llevan los certificados.
export const holder = () => (backend ? account.user?.name ?? '' : displayName(t(demoAccount.name)));
// `art`: una lámina grabada al lado (campus-plate.js); una por página.
export const emptyBox = (text, href, label, art = '') => (art ? plateState({ art, text, href, link: label }) : `<div class="campus-empty is-row"><p>${text}</p><a class="btn btn-primary btn-small" href="${href}">${label}</a></div>`);

export const pdfText = () => tr('Creando el PDF…', 'Creating the PDF…');
export const imageText = () => tr('Creando la imagen…', 'Creating the image…');
// Deja que se vea lo que cambió antes de un dibujo pesado, que ocupa al navegador. En una pestaña escondida no se espera.
const painted = () => new Promise((resolve) => { setTimeout(resolve, 100); requestAnimationFrame(() => setTimeout(resolve)); });
// Un botón que prepara un archivo: lo dice al tocarlo y, si falla, lo cuenta en un aviso. `work(say)` hace el trabajo; `say(texto)` cambia
// lo que dice el botón, solo cuando de verdad empieza otra etapa.
export async function making(button, text, work, toast, failed = tr('No se pudo crear el archivo. Vuelve a intentarlo.', 'The file could not be created. Please try again.')) {
    if (button.getAttribute('aria-busy') === 'true') return;
    const done = working(button, text);
    try {
        await painted();
        await work((stage) => { button.lastChild.data = stage; });
    } catch (error) {
        console.error(error);
        toast(failed, { tone: 'error' });
    } finally { done(); }
}
// Una parte que se volvió a dibujar entera: pone lo que decía antes y lo releva por lo de ahora (`change`: swapText o popNumber).
// Solo donde hay puro texto: un botón con ícono lo perdería.
export function relay(node, before, change) {
    const now = node?.textContent;
    if (!now || !before || now === before || node.childElementCount) return;
    node.textContent = before;
    change(node, now);
}

// Entrar de nuevo y volver a la misma página del campus.
export const signInHref = () => `./login.html?next=${encodeURIComponent(`./campus.html${location.hash}`)}`;
// Un cuadro que crece con lo escrito, sin barra propia: la página se lee entera.
export function grow(area) {
    area.style.minHeight = '0';
    area.style.minHeight = `${area.scrollHeight}px`;
}

// Desde cuándo y cómo tiene la persona un curso: { at (Date o null), source }. null si no lo tiene.
export function accessOf(id) {
    if (backend) {
        const entry = account.enrollments.find((row) => row.course === id);
        return entry ? { at: entry.grantedAt ? new Date(entry.grantedAt) : null, source: entry.source } : null;
    }
    const paid = purchases().find((row) => row.course === id);
    return { at: paid?.date ? atNoon(paid.date) : null, source: paid ? 'purchase' : 'free' };
}
