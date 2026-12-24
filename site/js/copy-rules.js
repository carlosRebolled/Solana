// Duplicar un curso, una clase o un artículo: cómo se llama la copia. Igual en el servidor y en la demostración del panel.
const LANGUAGES = { es: ' (copia)', en: ' (copy)' };

// «Fieldwork» → «Fieldwork (copy)», sin pasar de lo que cabe en el título. Un título vacío sigue vacío.
export function copyTitles(row, max = 160) {
    return Object.fromEntries(Object.entries(LANGUAGES).map(([key, mark]) => {
        const title = String(row[`title_${key}`] ?? '').trim();
        return [`title_${key}`, title ? `${title.slice(0, max - mark.length).trimEnd()}${mark}` : ''];
    }));
}

// «campo» → «campo-copy» y, si ya existe, «campo-copy-2», «campo-copy-3»…: quien llama prueba con `turn` 1, 2, 3.
export const copyId = (id, turn = 1) => `${String(id).replace(/-copy(-\d+)?$/, '').slice(0, 50).replace(/-+$/, '')}-copy${turn > 1 ? `-${turn}` : ''}`;
