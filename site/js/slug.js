// Nombre de archivo de una página en inglés, a partir de su título: «Fieldwork fundamentals» → fieldwork-fundamentals.
// Lo usan el sitio (data.js), el generador de páginas (scripts/build-seo.mjs) y el servidor (SeoService.js).
export const slugify = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70).replace(/-[^-]*$/, (rest) => (rest.length > 1 ? rest : ''));
