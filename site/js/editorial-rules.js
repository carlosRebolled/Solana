// Reglas del blog antes de publicar: la ficha editorial, lo que no puede faltar y el parecido con otros artículos.
// Las usan el servidor, el panel y su demostración. Cada opción: [clave, español, inglés].
export const AUDIENCES = [
    ['educators', 'Docentes y educadores', 'Teachers and educators'], ['leaders', 'Líderes de campamento', 'Camp leaders'], ['guides', 'Guías de naturaleza', 'Nature guides'],
    ['students', 'Estudiantes', 'Students'], ['families', 'Familias', 'Families'], ['institutions', 'Escuelas y organizaciones', 'Schools and organizations'], ['general', 'Público general', 'General public']
];
export const STAGES = [['discover', 'Descubre el tema', 'Discovering the topic'], ['consider', 'Compara opciones', 'Comparing options'], ['decide', 'Está por decidir', 'About to decide']];
export const KINDS = [['guide', 'Guía práctica', 'How-to guide'], ['pillar', 'Artículo principal', 'Pillar article'], ['research', 'Resumen de investigación', 'Research summary'], ['case', 'Caso o experiencia', 'Case or experience'], ['news', 'Noticia', 'News']];
export const EVIDENCE = [['high', 'Alta: estudios revisados por pares', 'High: peer-reviewed studies'], ['medium', 'Media: instituciones y expertos', 'Medium: institutions and experts'], ['low', 'Baja: experiencia u opinión', 'Low: experience or opinion']];
export const EDITORIAL_TEXTS = { keyword: 80, keywords: 300, problem: 300, cta: 160 };
export const EDITORIAL_LISTS = { audience: AUDIENCES, stage: STAGES, kind: KINDS, evidence: EVIDENCE };

export const SIMILAR_LIMIT = 60;

const has = (post, ...fields) => fields.some((field) => String(post[field] ?? '').trim());
// Lo que falta para publicar: [campo, español, inglés]. Solo se pide al pasar de borrador a publicado o programado.
export function publishingProblems(post) {
    const missing = [];
    const need = (ok, ...problem) => { if (!ok) missing.push(problem); };
    need(has(post, 'keyword'), 'keyword', 'Escribe la palabra clave principal.', 'Enter the main keyword.');
    need(has(post, 'sources'), 'sources', 'Agrega al menos una fuente.', 'Add at least one source.');
    need(has(post, 'evidence'), 'evidence', 'Elige la calidad de la evidencia.', 'Choose the quality of the evidence.');
    need(has(post, 'seo_title_en', 'seo_title_es'), 'seo_title_en', 'Escribe el título para buscadores.', 'Enter the title for search engines.');
    need(has(post, 'seo_description_en', 'seo_description_es'), 'seo_description_en', 'Escribe la descripción para buscadores.', 'Enter the description for search engines.');
    need(has(post, 'image_alt_en', 'image_alt_es'), 'image_alt_en', 'Describe qué se ve en la portada.', 'Describe what the cover shows.');
    return missing;
}

const wordsOf = (text) => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) ?? [];
// Grupos de tres palabras seguidas: dos textos se parecen si comparten frases, no solo palabras sueltas.
function phrases(text) {
    const words = wordsOf(text);
    return new Set(words.slice(2).map((_, index) => words.slice(index, index + 3).join(' ')));
}
const shared = (a, b) => (Math.min(a.size, b.size) ? Math.round((100 * [...a].filter((item) => b.has(item)).length) / Math.min(a.size, b.size)) : 0);

// Qué parte del texto más corto está en el otro, de 0 a 100, en el idioma en que más se parecen. Un texto de menos de 30 palabras no se compara.
export const similarity = (a, b) => Math.max(...['en', 'es'].map((lang) => {
    const [one, other] = [a, b].map((post) => phrases(post[`body_${lang}`]));
    return Math.min(one.size, other.size) < 28 ? 0 : shared(one, other);
}));

// El artículo que más se le parece, si llega al límite: { post, percent } o null.
export function tooSimilar(post, others) {
    const [closest] = others.map((other) => ({ post: other, percent: similarity(post, other) })).sort((a, b) => b.percent - a.percent);
    return closest?.percent >= SIMILAR_LIMIT ? closest : null;
}

// Por qué todavía no puede salir: { field, message, similar } o null. `approved`: alguien del equipo confirmó que lo leyó y lo aprueba.
export function publishBlock(post, { approved, others }) {
    const [missing] = publishingProblems(post);
    if (missing) return { field: missing[0], message: missing[1] };
    const close = tooSimilar(post, others);
    if (close) return { field: 'body_en', message: `El texto se parece un ${close.percent} % a «${close.post.title_en || close.post.title_es}». Cámbialo antes de publicarlo.`, similar: close.post.id };
    return approved ? null : { field: 'approved', message: 'Para publicar, alguien del equipo tiene que leer el artículo y aprobarlo.' };
}

// La ficha tal como se guarda, con `text(valor, campo, máximo)` y `oneOf(valor, claves, campo)` de quien la valida.
export const editorialInput = (body, text, oneOf) => ({
    ...Object.fromEntries(Object.entries(EDITORIAL_TEXTS).map(([name, max]) => [name, text(body[name], name, max)])),
    ...Object.fromEntries(Object.entries(EDITORIAL_LISTS).map(([name, list]) => [name, oneOf(body[name], list.map(([key]) => key), name)]))
});
