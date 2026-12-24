// Textos fijos de las páginas que se cambian en el panel («Textos del sitio»). Cada texto se reconoce por su versión
// original en inglés: `texts` es { 'Texto original': { es, en } }. Si el HTML cambia, ese texto vuelve a ser el del HTML.
// `data-rich-*`: títulos con *palabras resaltadas* y saltos de línea (los escribe sales.js con richTitle).
const VERSIONS = [['data-en', 'data-es'], ['data-soon-en', 'data-soon-es'], ['data-rich-en', 'data-rich-es']];

export function applyTexts(root, texts) {
    if (!Object.keys(texts).length) return;
    const changed = new Set();
    for (const [en, es] of VERSIONS) {
        for (const element of root.querySelectorAll(`[${en}]`)) {
            const original = element.getAttribute(en);
            if (!Object.hasOwn(texts, original)) continue;
            element.setAttribute(en, texts[original].en);
            element.setAttribute(es, texts[original].es);
            changed.add(element);
        }
    }
    // En el celular, una frase larga puede llevar al lado su versión corta (`data-short`). Si en el panel se cambió la larga y la
    // corta no, la corta diría otra cosa: en el celular se ve también la larga.
    for (const short of root.querySelectorAll('[data-short]')) {
        const long = short.previousElementSibling;
        if (!changed.has(long) || changed.has(short)) continue;
        long.classList.remove('solo-amplio');
        short.remove();
    }
}

// Lo que otro archivo del sitio vuelve a escribir según el momento (login.js, pago.js, editorial.js): cambiarlo aquí no se vería.
// Las preguntas de la portada (#faq) tienen su propia pestaña, donde también se agregan, se ordenan y se quitan.
const WRITTEN = '#faq, noscript, #login-form, #auth-title, #auth-back, .auth-lead, .auth-foot, .auth-soon-note, #checkout-lead, .checkout-preview-note, .d-soon-note';

// La parte de la página donde sale un texto: su título (en los dos idiomas) y, si se puede ir ahí, su dirección.
const AREAS = [['header, .sales-header', { es: 'Menú de arriba', en: 'Top menu' }], ['footer', { es: 'Pie de página', en: 'Footer' }], ['dialog', { es: 'Ventanas que se abren', en: 'Pop-up windows' }]];
function placeOf(element) {
    const area = AREAS.find(([selector]) => element.closest(selector));
    if (area) return { id: '', ...area[1] };
    const section = element.closest('main section');
    const title = section?.querySelector('h1[data-en], h2[data-en], h1[data-rich-en], h2[data-rich-en]');
    if (!title) return { id: section?.id ?? '', es: '', en: '' };
    const plain = (value) => value.replace(/\*/g, '').replace(/\s+/g, ' ');
    return { id: section.id, en: plain(title.getAttribute('data-en') ?? title.getAttribute('data-rich-en')), es: plain(title.getAttribute('data-es') ?? title.getAttribute('data-rich-es')) };
}

// Textos de una página, en el orden en que salen. `soon`: el que se ve mientras PayPal no esté activo. `rich`: título con resaltados.
// `phone`: solo sale en el celular.
export function textsOf(root) {
    return VERSIONS.flatMap(([en, es]) => [...root.querySelectorAll(`[${en}][${es}]`)]
        .filter((element) => !element.closest(WRITTEN))
        .map((element) => ({ key: element.getAttribute(en), es: element.getAttribute(es), soon: en === 'data-soon-en', ...(en === 'data-rich-en' ? { rich: true } : {}), ...(element.closest('.solo-celular') ? { phone: true } : {}), place: placeOf(element) })));
}
