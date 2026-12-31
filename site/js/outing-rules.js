// Salidas de campo (#outings): qué guarda cada página y las cuentas que se hacen con ellas, sin pantalla ni almacenamiento. Los
// datos viven en campus-outings-store.js. Sigue la hoja de campo impresa (field-sheet.js).
//
// Un cuaderno es { id, name } (BOOKS_KEY) y cada salida dice en `book` en cuál está; las de antes de tener varios están en FIRST_BOOK.
// { id, book?, date: 'AAAA-MM-DD', start?, end?: 'HH:MM', place?, weather?: ['sunny'…], people?, goal?, course?, seen?, ideas?, next?,
//   measures?: [[qué, cuánto]], pages?: [[observado, ideas]] }. `pages` son las hojas que se le agregan a una salida cuando no cabe en una. Lo vacío no se guarda. El lugar se escribe a mano: nunca se pide la ubicación del teléfono.
import { isDay, isTime } from './planner-rules.js';
import { mergeText } from './merge-text.js';

export const OUTINGS_KEY = 'solara-demo-outings';
export const BOOKS_KEY = 'solara-demo-notebooks';
export const FIRST_BOOK = 'primero';
export const BOOK_NAME = 60;
// El servidor acepta hasta 300 KB por clave (MAX_STATE_BYTES): se avisa antes de llegar y nunca se pierde lo ya guardado.
export const NEAR = 200_000;
export const FULL = 280_000;
export const SKIES = ['sunny', 'cloudy', 'rain', 'wind'];
export const LIMITS = { book: 40, place: 120, people: 120, goal: 200, course: 80, next: 300, seen: 4000, ideas: 4000 };
// Al unir lo escrito en dos dispositivos quedan las líneas de los dos y puede pasar de lo que cabe en el cuadro: se lee completo.
const JOINED = { seen: 3, ideas: 3 };
export const MAX_MEASURES = 12;
export const MEASURE_LIMITS = [60, 40];
export const MAX_PAGES = 20; // hojas agregadas por salida

// Los espacios del final se dejan: la persona puede estar en medio de una frase.
const text = (value, max) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').slice(0, max) : '');
const measures = (value) => (Array.isArray(value) ? value.filter(Array.isArray).map((pair) => MEASURE_LIMITS.map((max, at) => text(pair[at], max))).filter((pair) => pair.some((part) => part.trim())).slice(0, MAX_MEASURES) : []);

// Las hojas en blanco del final no se guardan; una en blanco entre dos escritas sí, para no cambiar el orden.
function pages(value) {
    const list = (Array.isArray(value) ? value : []).filter(Array.isArray).slice(0, MAX_PAGES).map((pair) => [0, 1].map((at) => text(pair[at], LIMITS.seen * JOINED.seen)));
    while (list.length && !list.at(-1).some((part) => part.trim())) list.pop();
    return list;
}

// Une las hojas agregadas en dos dispositivos: cada columna, línea por línea.
export const mergePages = (before = [], own = [], other = []) => Array.from({ length: Math.max(own.length, other.length) }, (_, at) => [0, 1].map((side) => mergeText(before[at]?.[side] ?? '', own[at]?.[side] ?? '', other[at]?.[side] ?? '')));

// Una salida bien formada, o null si no se puede leer (viene del navegador o de otro dispositivo).
export function cleanOuting(raw) {
    if (typeof raw?.id !== 'string' || !raw.id || !isDay(raw.date)) return null;
    return Object.fromEntries(Object.entries({
        id: raw.id, date: raw.date, start: isTime(raw.start) ? raw.start : '', end: isTime(raw.end) ? raw.end : '',
        weather: Array.isArray(raw.weather) ? SKIES.filter((sky) => raw.weather.includes(sky)) : [],
        ...Object.fromEntries(Object.entries(LIMITS).map(([field, max]) => [field, text(raw[field], max * (JOINED[field] ?? 1))])),
        measures: measures(raw.measures), pages: pages(raw.pages)
    }).filter(([, value]) => (typeof value === 'string' ? value.trim() : value.length)));
}
// Primero la más reciente.
export const sortOutings = (list) => [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.start ?? '').localeCompare(a.start ?? '') || b.id.localeCompare(a.id));
export const cleanOutings = (value) => (Array.isArray(value) ? sortOutings(value.map(cleanOuting).filter(Boolean)) : []);

// Una página en la que solo está la fecha, la hora o el curso todavía no se guarda.
export const isBlank = (outing) => !['place', 'people', 'goal', 'seen', 'ideas', 'next', 'weather', 'measures', 'pages'].some((field) => outing?.[field]?.length && String(outing[field]).trim());

// Cuánto duró, en minutos, o null si falta una hora. Una salida de noche puede terminar al día siguiente.
const clock = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const minutesOf = (outing) => (outing.start && outing.end && outing.start !== outing.end ? (clock(outing.end) - clock(outing.start) + 1440) % 1440 : null);

const plain = (value) => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const samePlace = (a, b) => Boolean(plain(a)) && plain(a) === plain(b);
// La visita anterior al mismo lugar, para seguir con la pregunta que quedó y poder comparar.
export const lastVisit = (list, outing) => (outing.place ? sortOutings(list).find((other) => other.id !== outing.id && samePlace(other.place, outing.place)
    && (other.date < outing.date || (other.date === outing.date && (other.start ?? '') < (outing.start ?? '')))) ?? null : null);
// La última pregunta sin volver a su lugar: { outing, question }, o null.
export function openQuestion(list) {
    const sorted = sortOutings(list);
    const outing = sorted.find((entry, at) => entry.next && !sorted.slice(0, at).some((later) => samePlace(later.place, entry.place)));
    return outing ? { outing, question: outing.next.trim() } : null;
}
// Todas las hojas de un cuaderno, de la primera a la última: { outing, leaf }. Cada salida trae dos, como el ejemplo: `leaf` 0 es la de los
// datos y 1 la de los renglones. Las que se agregaron antes a una misma salida siguen después.
export const leafCount = (outing) => 1 + Math.max(1, outing.pages?.length ?? 0);
export const leavesOf = (list) => sortOutings(list).reverse().flatMap((outing) => Array.from({ length: leafCount(outing) }, (_, leaf) => ({ outing, leaf })));

// Los cuadernos bien formados, sin repetir.
export const cleanBooks = (value) => (Array.isArray(value) ? value : []).filter((book, at, all) => typeof book?.id === 'string' && book.id && book.id.length <= LIMITS.book && all.findIndex((other) => other?.id === book.id) === at)
    .map(({ id, name }) => ({ id, name: text(name, BOOK_NAME).trim() }));
// En qué cuaderno está una salida. Si el suyo ya no existe, queda en el primero: nada se pierde de vista.
export const bookOf = (outing, books) => (books.some(({ id }) => id === outing.book) ? outing.book : FIRST_BOOK);
// Los que se muestran: los guardados y, si hay salidas sin cuaderno, también el primero.
export const allBooks = (books, list) => (!books.some(({ id }) => id === FIRST_BOOK) && list.some((outing) => bookOf(outing, books) === FIRST_BOOK) ? [{ id: FIRST_BOOK, name: '' }, ...books] : books);
export const placesOf = (list) => list.reduce((places, { place }) => (place?.trim() && !places.some((other) => samePlace(other, place)) ? [...places, place.trim()] : places), []);

export function matches(outing, query, extra = '') {
    const all = plain([outing.place, outing.people, outing.goal, outing.seen, outing.ideas, outing.next, outing.date, ...(outing.measures ?? []).flat(), ...(outing.pages ?? []).flat(), extra].join(' '));
    return plain(query).split(' ').every((word) => all.includes(word));
}

// Lo que resume varias salidas. `minutes` suma solo las que tienen las dos horas, y `timed` dice cuántas son.
export function recordOf(list) {
    const days = list.map(({ date }) => date).sort();
    const timed = list.map(minutesOf).filter((minutes) => minutes !== null);
    return { count: list.length, days: new Set(days).size, from: days[0] ?? '', to: days.at(-1) ?? '', places: placesOf(list), minutes: timed.reduce((sum, minutes) => sum + minutes, 0), timed: timed.length };
}
