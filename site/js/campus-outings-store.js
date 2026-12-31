// Las salidas de campo de cada persona: una lista con id en este navegador que, con servidor, campus-sync.js lleva a la cuenta,
// igual que el calendario (campus-planner.js). Las cuentas están en outing-rules.js.
import { store } from './campus-activity.js';
import { cleanOuting, cleanOutings, cleanBooks, allBooks, bookOf, OUTINGS_KEY, BOOKS_KEY, FIRST_BOOK, NEAR, FULL } from './outing-rules.js';

let cache = { raw: null, list: [] };
const raw = () => { try { return localStorage.getItem(OUTINGS_KEY) ?? ''; } catch { return ''; } };
export function readOutings() {
    const now = raw();
    if (now !== cache.raw) cache = { raw: now, list: cleanOutings(store.read(OUTINGS_KEY, [])) };
    return cache.list;
}
export const findOuting = (id) => readOutings().find((outing) => outing.id === id) ?? null;
export const nearlyFull = () => raw().length > NEAR;

// '' si quedó guardado; 'full' si ya no cabe más; 'blocked' si el navegador no deja guardar.
function commit(next) {
    const text = JSON.stringify(next);
    if (text === raw()) return '';
    if (text.length > FULL && text.length > raw().length) return 'full';
    if (!store.write(OUTINGS_KEY, next)) return 'blocked';
    dispatchEvent(new CustomEvent('solara:outings'));
    return '';
}
export const newOutingId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export function saveOuting(outing) {
    const clean = cleanOuting(outing);
    if (!clean) return 'invalid';
    const list = readOutings();
    return commit(list.some(({ id }) => id === clean.id) ? list.map((entry) => (entry.id === clean.id ? clean : entry)) : [clean, ...list]);
}
export const removeOuting = (id) => commit(readOutings().filter((outing) => outing.id !== id));

// ── Los cuadernos ──
const storedBooks = () => cleanBooks(store.read(BOOKS_KEY, []));
export const readBooks = () => allBooks(storedBooks(), readOutings());
export const findBook = (id) => readBooks().find((book) => book.id === id) ?? null;
export const outingsIn = (id) => { const books = storedBooks(); return readOutings().filter((outing) => bookOf(outing, books) === id); };
// En el que se escribió la última salida; si no hay ninguna, el último que se creó.
export const currentBook = () => { const [latest] = readOutings(); return latest ? bookOf(latest, storedBooks()) : readBooks().at(-1)?.id ?? FIRST_BOOK; };
const writeBooks = (books) => (store.write(BOOKS_KEY, books) ? '' : 'blocked');
export function saveBook(book) {
    const books = storedBooks();
    return writeBooks(books.some(({ id }) => id === book.id) ? books.map((entry) => (entry.id === book.id ? book : entry)) : book.id === FIRST_BOOK ? [book, ...books] : [...books, book]);
}
/** Borra un cuaderno con sus salidas y las devuelve, para poder deshacer con `restoreBook`. */
export function removeBook(id) {
    const gone = { book: findBook(id), outings: outingsIn(id) };
    commit(readOutings().filter((outing) => !gone.outings.some((entry) => entry.id === outing.id)));
    writeBooks(storedBooks().filter((book) => book.id !== id));
    return gone;
}
export function restoreBook({ book, outings }) {
    saveBook(book);
    return commit(cleanOutings([...outings, ...readOutings()]));
}
