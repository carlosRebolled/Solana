// Listas que se marcan en los artículos («- [ ] » en el texto, ver parseBody en posts.js). Lo marcado se queda en este navegador, por
// artículo, en la clave solara-listas: { artículo: [clave de cada punto marcado] }. No se envía a ningún lado.
const STORE = 'solara-listas';

// Clave corta de un texto (FNV-1a de 32 bits): alcanza para distinguir los puntos de una lista.
function shortKey(text) {
    let hash = 0x811c9dc5;
    for (const char of text) hash = Math.imul(hash ^ char.codePointAt(0), 0x01000193);
    return (hash >>> 0).toString(36);
}

// Los puntos para marcar de un artículo, en orden. `sections`: lo que devuelve parseBody.
export const checkItems = (sections) => sections.flatMap(([, blocks]) => blocks.filter((block) => block.list === 'check').flatMap((block) => block.items));

// Una clave por punto. Sale de su texto en los dos idiomas: la marca sigue ahí al cambiar de idioma y se borra si el equipo cambia ese
// punto. Si las dos versiones no tienen los mismos puntos, cada una lleva sus marcas. Dos puntos con el mismo texto no se confunden.
export function checkKeys(own, other = []) {
    const seen = new Map();
    return own.map((text, index) => {
        const base = shortKey(own.length === other.length ? [text, other[index]].sort().join('\n') : text);
        const times = (seen.get(base) ?? 0) + 1;
        seen.set(base, times);
        return times === 1 ? base : `${base}-${times}`;
    });
}

function readAll() {
    try {
        const stored = JSON.parse(localStorage.getItem(STORE));
        return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    } catch {
        return {};
    }
}

// Lo marcado en un artículo. Solo cuentan los puntos que el artículo tiene hoy.
export function readMarks(id, keys) {
    const stored = readAll()[id];
    return new Set(Array.isArray(stored) ? stored.filter((key) => keys.includes(key)) : []);
}

export function saveMarks(id, marks) {
    const { [id]: old, ...rest } = readAll();
    const all = marks.size ? { ...rest, [id]: [...marks] } : rest;
    try {
        if (Object.keys(all).length) localStorage.setItem(STORE, JSON.stringify(all));
        else localStorage.removeItem(STORE);
    } catch { /* sin almacenamiento, las marcas duran lo que la página */ }
}

// Enciende las casillas de un artículo ya dibujado y su tarjeta («6 de 16 listos», «Quitar marcas»). Devuelve cómo apagarlas, para
// cuando el artículo se vuelve a dibujar en otro idioma. `tr`: el texto en el idioma de la página.
export function startChecklist(root, id, keys, tr) {
    const boxes = [...root.querySelectorAll('input[data-check]')];
    const card = root.querySelector('[data-checklist]');
    if (!boxes.length || !card) return () => {};
    let marks = readMarks(id, keys);
    let cleared = null; // lo que había antes de «Quitar marcas», para poder deshacerlo
    const [count, bar, clear] = ['count', 'bar', 'clear'].map((name) => card.querySelector(`[data-checklist-${name}]`));

    function show() {
        for (const box of boxes) box.checked = marks.has(box.dataset.check);
        const total = keys.length;
        const text = marks.size === total ? tr(`Todo listo: ${total} de ${total}`, `All done: ${total} of ${total}`) : tr(`${marks.size} de ${total} listos`, `${marks.size} of ${total} done`);
        if (count.textContent !== text) count.textContent = text;
        bar.style.setProperty('--done', marks.size / total);
        card.classList.toggle('is-done', marks.size === total);
        clear.textContent = cleared ? tr('Deshacer', 'Undo') : tr('Quitar marcas', 'Clear');
        // Sigue recibiendo el foco aunque no haya nada que quitar: quien llega con el teclado no lo pierde al usarlo.
        clear.setAttribute('aria-disabled', String(!cleared && !marks.size));
    }
    const change = ({ target }) => {
        if (!target.matches('input[data-check]')) return;
        if (target.checked) marks.add(target.dataset.check); else marks.delete(target.dataset.check);
        cleared = null;
        saveMarks(id, marks);
        show();
    };
    const click = () => {
        if (!cleared && !marks.size) return;
        [marks, cleared] = cleared ? [cleared, null] : [new Set(), marks];
        saveMarks(id, marks);
        show();
    };
    // Marcado en otra pestaña con el mismo artículo.
    const elsewhere = ({ key }) => { if (key === STORE || key === null) { marks = readMarks(id, keys); cleared = null; show(); } };

    // En celular la cuenta queda fija debajo de la barra del sitio, que cambia de alto con el tamaño de letra.
    const top = document.querySelector('.d-top');
    const measure = new ResizeObserver(() => root.style.setProperty('--top-bar', `${top.offsetHeight}px`));
    if (top) measure.observe(top);
    root.addEventListener('change', change);
    clear.addEventListener('click', click);
    addEventListener('storage', elsewhere);
    show();
    return () => {
        measure.disconnect();
        root.removeEventListener('change', change);
        removeEventListener('storage', elsewhere);
    };
}
