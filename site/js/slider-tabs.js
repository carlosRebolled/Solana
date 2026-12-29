// Pestaña deslizante: en los menús de opciones (Idioma, Modo de color, Tamaño de texto y el filtro
// por nivel de la portada) el fondo de la opción elegida se desliza hasta la nueva en vez de saltar.
// Funciona con cualquier grupo que use aria-pressed. Como Configuración se vuelve a dibujar en cada
// clic, se recuerda dónde estaba la pestaña de cada grupo para que se deslice desde ahí.
const GROUPS = '.d-segment, .d-lang, #level-filter';
const last = new Map();

const keyOf = (group) => group.dataset.group || group.id || '';
const place = (thumb, box) => {
    thumb.style.width = `${box.w}px`;
    thumb.style.height = `${box.h}px`;
    thumb.style.transform = `translate(${box.x}px, ${box.y}px)`;
};

function sync(group) {
    const active = group.querySelector(':scope > [aria-pressed="true"]');
    let thumb = group.querySelector(':scope > .seg-thumb');
    if (!active) {
        if (thumb) thumb.style.opacity = '0';
        return;
    }
    if (!active.offsetWidth) return; // grupo escondido (panel cerrado): se acomoda al abrirse
    const box = { x: active.offsetLeft, y: active.offsetTop, w: active.offsetWidth, h: active.offsetHeight };
    const before = last.get(keyOf(group));
    if (!thumb) {
        thumb = Object.assign(document.createElement('span'), { className: 'seg-thumb' });
        thumb.setAttribute('aria-hidden', 'true');
        group.prepend(thumb);
        group.classList.add('has-thumb');
        // Grupo nuevo: aparece donde estaba antes (sin animar) y desde ahí se desliza.
        thumb.classList.add('is-still');
        place(thumb, before ?? box);
        thumb.getBoundingClientRect();
        thumb.classList.remove('is-still');
    }
    thumb.style.opacity = '';
    place(thumb, box);
    last.set(keyOf(group), box);
}

let queued = false;
function syncAll() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
        queued = false;
        for (const group of document.querySelectorAll(GROUPS)) sync(group);
    });
}

export function setupSliderTabs() {
    syncAll();
    new MutationObserver(syncAll).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed', 'hidden'] });
    addEventListener('resize', syncAll);
    document.fonts?.ready.then(syncAll);
}
