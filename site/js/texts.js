// Textos fijos de las páginas que se cambian en el panel («Textos del sitio»). Cada texto se reconoce por su versión
// original en inglés: `texts` es { 'Texto original': { es, en } }. Si el HTML cambia, ese texto vuelve a ser el del HTML.
const VERSIONS = [['data-en', 'data-es'], ['data-soon-en', 'data-soon-es']];

export function applyTexts(root, texts) {
    if (!Object.keys(texts).length) return;
    for (const [en, es] of VERSIONS) {
        for (const element of root.querySelectorAll(`[${en}]`)) {
            const original = element.getAttribute(en);
            if (!Object.hasOwn(texts, original)) continue;
            element.setAttribute(en, texts[original].en);
            element.setAttribute(es, texts[original].es);
        }
    }
}

// Lo que otro archivo del sitio vuelve a escribir según el momento (login.js, pago.js, editorial.js): cambiarlo aquí no se vería.
const WRITTEN = 'noscript, #login-form, #auth-title, #auth-back, .auth-lead, .auth-foot, .auth-soon-note, #checkout-lead, .checkout-preview-note, .d-soon-note';

// Textos de una página, en el orden en que salen. `soon`: el que se ve mientras PayPal no esté activo.
export function textsOf(root) {
    return VERSIONS.flatMap(([en, es]) => [...root.querySelectorAll(`[${en}][${es}]`)]
        .filter((element) => !element.closest(WRITTEN))
        .map((element) => ({ key: element.getAttribute(en), es: element.getAttribute(es), soon: en === 'data-soon-en' })));
}
