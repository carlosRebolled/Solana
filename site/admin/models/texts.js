// Modelo de los textos fijos del sitio: los originales se leen de las páginas; los cambios, del ajuste `texts`.
import { PAGES as FILES } from '../../js/addresses.js';
import { textsOf } from '../../js/texts.js';
import { changedMeanwhile, STALE_TEXT } from '../../js/changed-meanwhile.js';
import { inEnglish } from '../../js/server-messages.js';
import { tr } from '../core/language.js';
import { Settings } from './site.js';

export const PAGES = [
    ['index', tr('Portada', 'Home page')], ['organizaciones', tr('Organizaciones', 'Organizations')], ['catalogo', tr('Cursos', 'Courses')], ['curso', tr('Página de un curso', 'Course page')],
    ['blog', 'Blog'], ['articulo', tr('Artículo del blog', 'Blog post')], ['pago', tr('Pago', 'Checkout')], ['login', tr('Entrar y crear cuenta', 'Sign in and create an account')],
    ['campus', 'Campus'], ['clase', tr('Clase', 'Lesson')], ['certificado', tr('Certificado', 'Certificate')], ['404', tr('Página no encontrada', 'Page not found')]
];

async function read([page, label]) {
    const response = await fetch(new URL(page === 'index' ? './' : `./${FILES[page] ?? page}.html`, document.baseURI));
    // Las páginas de un curso o un artículo responden 404 si no se dice cuál, pero traen sus textos.
    const texts = textsOf(new DOMParser().parseFromString(await response.text(), 'text/html'));
    if (!texts.length || !(response.ok || response.status === 404)) throw new Error(tr(`No se pudo leer la página «${label}». Inténtalo de nuevo.`, `The “${label}” page could not be read. Try again.`));
    return texts;
}

// Un texto repetido en varias páginas (el menú, el pie) sale una sola vez, con la lista de páginas donde está.
export function merge(pages, changes) {
    const items = new Map();
    for (const { page, texts } of pages) {
        for (const text of texts) {
            const item = items.get(text.key) ?? { ...text, pages: [], places: {} };
            if (!item.pages.includes(page)) item.pages.push(page);
            if (!text.phone) delete item.phone; // también sale fuera del celular
            // En qué parte de cada página sale: la primera, si se repite.
            item.places[page] ??= text.place;
            items.set(text.key, item);
        }
    }
    return [...items.values()].map((item) => ({ ...item, change: Object.hasOwn(changes, item.key) ? changes[item.key] : null }));
}

const current = async () => (await Settings.get()).settings.texts ?? {};

export const Texts = {
    async all() {
        const [changes, ...pages] = await Promise.all([current(), ...PAGES.map(async (entry) => ({ page: entry[0], texts: await read(entry) }))]);
        return merge(pages, changes);
    },
    // Se parte de lo último guardado para no pisar los demás textos que otra persona cambió mientras tanto. `value` null: vuelve
    // al original. `before`: lo que mostraba la ventana; si este mismo texto ya es otro, no se reemplaza sin verlo.
    async save(key, value, before) {
        const { [key]: now = null, ...rest } = await current();
        if (changedMeanwhile(before, now, value)) throw Object.assign(new Error(tr(STALE_TEXT, inEnglish(STALE_TEXT))), { status: 409, code: 'stale' });
        await Settings.save('texts', value ? { ...rest, [key]: value } : rest);
    }
};
