// Buscador del encabezado. Un botón con forma de barra abre un panel con sugerencias numeradas y,
// en la última fila, el campo para escribir la búsqueda. Al escribir, las filas pasan a ser los
// resultados: cursos, áreas, artículos del blog y páginas del sitio.
//
// Las sugerencias salen del documento «Solara — Master market, buyer persona & go-to-market brief»
// (Drive): lo que buscan las organizaciones (directores de campamentos, centros de naturaleza,
// escuelas y programas juveniles: capacitar al personal, diseñar programas, seguridad) y lo que busca
// la persona que estudia o recién se graduó (experiencia práctica, cursos cortos con certificado de
// finalización). Cada sugerencia lleva a una página que existe; si un artículo no está publicado, su
// sugerencia no se muestra. No promete empleo ni certificaciones oficiales.
import { courses, englishCourses, schools, paths, backend, pageHref, isForSale } from './data.js';
import { fitPlaceholder } from './fit-placeholder.js';

const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'es');
const tr = (es, en) => (lang() === 'en' ? en : es);
const pick = (pair) => (Array.isArray(pair) ? pair[lang() === 'en' ? 1 : 0] : pair);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const normalize = (value) => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const ORGS = ['Organizaciones', 'Organizations'];
const STUDENTS = ['Estudiantes', 'Students'];

// Sugerencias para quien llega por primera vez y no sabe qué buscar.
const SUGGESTIONS = [
    { label: ['Capacitar al personal de mi campamento', 'Train my camp staff'], who: ORGS, href: './organizaciones.html' },
    { label: ['Preparar una gira educativa con objetivos de aprendizaje', 'Plan a field trip with learning goals'], who: ORGS, post: 'preparar-gira-educativa' },
    { label: ['Revisar la seguridad de una salida de campo', 'Check the safety of a field outing'], who: ORGS, post: 'salida-de-campo-segura' },
    { label: ['Ganar experiencia práctica en trabajo de campo', 'Gain hands-on fieldwork experience'], who: STUDENTS, course: 'campo' },
    { label: ['Cursos cortos con certificado de finalización', 'Short courses with a certificate of completion'], who: STUDENTS, href: './catalogo.html' },
    { label: ['Observar biodiversidad con un método', 'Observe biodiversity with a method'], who: STUDENTS, post: 'observar-biodiversidad' }
];

// Páginas del sitio, con las palabras con que las buscaría cada persona (en los dos idiomas).
const PAGES = [
    { title: ['Organizaciones', 'Organizations'], href: './organizaciones.html',
        words: 'organizacion campamento campamentos centro naturaleza escuela colegio programa juvenil jovenes capacitacion capacitar personal equipo staff consejeros counselors instructores educadores diseno programas curriculo director camp school nature center youth training team design' },
    { title: ['Todos los cursos', 'All courses'], href: './catalogo.html',
        words: 'catalogo cursos curso cortos en linea online certificado finalizacion precio experiencia practica estudiante graduado courses short certificate completion price hands-on student graduate' },
    { title: ['Practica: lee un paisaje', 'Practice: read a landscape'], href: './practica.html',
        words: 'practica ejercicio gratis paisaje foto lamina grabado observar mirar terreno agua luz sombra volcan playa bosque arenal irazu corcovado monteverde manuel antonio el jobo costa rica practice exercise free landscape photo engraving observe land water light shade volcano beach forest' },
    { title: ['Verificar un certificado', 'Verify a certificate'], href: './certificado.html',
        words: 'verificar comprobar validar folio numero autentico valido constancia diploma verify check validate number genuine valid authentic credential' },
    { title: ['Blog', 'Blog'], href: './blog.html', words: 'blog articulos guias consejos articles guides tips' },
    { title: ['Preguntas frecuentes', 'Frequently asked questions'], href: './#preguntas',
        words: 'preguntas frecuentes dudas pago pagar certificado devolucion reembolso duracion cuanto dura questions faq payment refund certificate how long' },
    { title: ['Escríbenos', 'Write to us'], href: './#escribenos', help: true,
        words: 'escribenos contacto contactar correo ayuda soporte mensaje contact email help support message' },
    { title: ['Cómo funciona', 'How it works'], href: './#como-funciona', words: 'como funciona pasos clases campus how it works steps lessons' },
    { title: ['Mi campus', 'My campus'], href: './campus.html', words: 'campus mis cursos progreso certificados cuenta my courses progress certificates account' },
    { title: ['Política de privacidad', 'Privacy policy'], href: './privacidad.html', words: 'privacidad datos personales borrar cuenta privacy personal data delete' },
    { title: ['Condiciones de uso', 'Terms of use'], href: './condiciones.html', words: 'condiciones terminos uso reembolso devolucion garantia retracto acceso 12 meses extension creditos referidos menores terms conditions refund guarantee access credits' }
];

// Palabras que no ayudan a buscar.
const STOP = new Set('de del la el los las en y o a al para por con sin mi mis tu tus un una unos unas que como se su sus es lo the of and or to for in on my your how what a an is with'.split(' '));
// Cada palabra se compara por su comienzo (hasta 5 letras): «capacitar» encuentra «capacitación» y
// «seguridad», «segura».
const terms = (query) => normalize(query).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 && !STOP.has(word)).map((word) => word.slice(0, 5));

let posts = null; // [{ id, es: [título, resumen, texto], en: [...] }]
let postsLoading = null;
function loadPosts() {
    postsLoading ??= (async () => {
        try {
            if (!backend) {
                const { staticPosts } = await import('./posts.js');
                posts = staticPosts.map((post) => ({ id: post.id, es: post.es, en: post.en }));
            } else {
                const response = await fetch('/api/posts', { credentials: 'same-origin', headers: { 'X-Solara': '1' } });
                const list = response.ok ? (await response.json()).posts : [];
                posts = list.map((post) => ({
                    id: post.id,
                    es: [post.title_es, post.excerpt_es, post.body_es],
                    en: [post.title_en || post.title_es, post.excerpt_en || post.excerpt_es, post.body_en || post.body_es]
                }));
            }
        } catch {
            posts = [];
        }
    })();
    return postsLoading;
}
const postHref = (id) => `./articulo.html?post=${encodeURIComponent(id)}`;

// Todo lo que se puede encontrar, con su título en el idioma actual.
function entries() {
    const list = [];
    for (const course of courses) {
        if (course.archived) continue;
        const [titleEn, descriptionEn, lessonsEn = []] = englishCourses[course.id] ?? [];
        const kinds = { soon: tr('Curso · Próximamente', 'Course · Coming soon'), presale: tr('Curso · Early Bird', 'Course · Early Bird') };
        list.push({
            kind: kinds[course.state] ?? tr('Curso', 'Course'),
            title: tr(course.title, titleEn ?? course.title), href: pageHref('course', course.id, lang()), rank: 3,
            head: normalize(`${course.title} ${titleEn ?? ''}`),
            body: normalize([course.description, descriptionEn, course.level, ...(course.lessons ?? []).flat(), ...lessonsEn.flat(), 'curso course certificado certificate'].join(' '))
        });
    }
    // Un código de beca se escribe en la ficha del curso: cada resultado la abre con esa caja a la vista (course.js, «#beca»).
    for (const course of courses.filter(isForSale)) {
        const title = [`Usar una beca en ${course.title}`, `Use a scholarship for ${englishCourses[course.id]?.[0] ?? course.title}`];
        list.push({ kind: tr('Beca', 'Scholarship'), title: pick(title), href: `${pageHref('course', course.id, lang())}#beca`, rank: 2, only: /^(beca|schol)/,
            head: 'beca becas becado codigo scholarship scholarships code', body: 'colegio institucion convenio gratis usar school institution free use' });
    }
    for (const school of schools) {
        list.push({ kind: tr('Área', 'Area'), title: pick(school.title), href: `./catalogo.html?escuela=${school.id}`, rank: 2,
            head: normalize(school.title.join(' ')), body: normalize(school.description.join(' ')) });
    }
    for (const path of paths) {
        list.push({ kind: tr('Ruta', 'Path'), title: pick(path.title), href: `./catalogo.html?ruta=${path.id}`, rank: 2,
            head: normalize(path.title.join(' ')), body: normalize(path.description.join(' ')) });
    }
    for (const post of posts ?? []) {
        list.push({ kind: tr('Artículo', 'Article'), title: pick([post.es[0], post.en[0]]), href: postHref(post.id), rank: 1,
            head: normalize(`${post.es[0]} ${post.en[0]}`), body: normalize(`${post.es[1]} ${post.en[1]} ${post.es[2]} ${post.en[2]}`) });
    }
    for (const page of PAGES) {
        list.push({ kind: tr('Página', 'Page'), title: pick(page.title), href: page.href, help: page.help, rank: 2,
            head: normalize(page.title.join(' ')), body: normalize(page.words) });
    }
    return list;
}

// Resultados: cuenta cuántas palabras de la búsqueda aparecen; pesan más las del título.
export function search(query, limit = 6) {
    const words = terms(query);
    if (!words.length) return [];
    const scored = entries()
        .filter((entry) => !entry.only || words.some((word) => entry.only.test(word)))
        .map((entry) => {
            let found = 0;
            let score = 0;
            for (const word of words) {
                if (entry.head.includes(word)) { found += 1; score += 3; }
                else if (entry.body.includes(word)) { found += 1; score += 1; }
            }
            return { entry, found, score: score + entry.rank / 10 };
        })
        .filter(({ found }) => found > 0)
        .sort((a, b) => b.found - a.found || b.score - a.score);
    // Con varias palabras, solo lo que tiene (casi) todas: «capacitar consejeros» no trae cualquier
    // artículo que diga «capacitar».
    const best = scored[0]?.found ?? 0;
    const needed = Math.max(1, best - (words.length >= 3 ? 1 : 0));
    return scored.filter(({ found }) => found >= needed).slice(0, limit).map(({ entry }) => entry);
}

// Sugerencias que hoy llevan a algo que existe.
function suggestions() {
    return SUGGESTIONS.flatMap((item) => {
        let href = item.href;
        if (item.course) {
            if (!courses.some((course) => course.id === item.course && !course.archived)) return [];
            href = pageHref('course', item.course, lang());
        }
        if (item.post) {
            if (!posts?.some((post) => post.id === item.post)) return [];
            href = postHref(item.post);
        }
        return [{ title: pick(item.label), kind: pick(item.who), href }];
    });
}

const searchIcon = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
const enterIcon = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 5v7a3 3 0 0 1-3 3H6"/><path d="m10 11-4 4 4 4"/></svg>';
const upIcon = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>';
const downIcon = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';

let root;
let input;
let panel;
let list;
let rows = [];
let active = 0;
const isOpen = () => !panel.hidden;

function draw() {
    const query = input.value.trim();
    const results = query ? search(query) : suggestions();
    rows = results;
    if (query && !results.length) {
        rows = [
            { title: tr('Escríbenos y te ayudamos a encontrarlo', 'Write to us and we will help you find it'), kind: tr('Ayuda', 'Help'), href: './#escribenos', help: true },
            { title: tr('Ver todos los cursos', 'See all courses'), kind: tr('Página', 'Page'), href: './catalogo.html' }
        ];
    }
    active = Math.min(active, Math.max(rows.length - 1, 0));
    panel.querySelector('.d-search-title').textContent = query ? tr('Resultados', 'Results') : tr('¿Qué quieres encontrar?', 'What are you looking for?');
    const empty = panel.querySelector('.d-search-empty');
    empty.hidden = !(query && !results.length);
    empty.textContent = tr(`No encontramos resultados para «${query}».`, `No results for “${query}”.`);
    list.innerHTML = rows.map((row, index) => `<li role="presentation"><a class="d-search-row" id="search-option-${index}" role="option" tabindex="-1" href="${esc(row.href)}"${row.help ? ' data-open-help' : ''} aria-selected="${index === active}">
            <span class="d-search-num" aria-hidden="true">${index + 1}</span><span class="d-search-text">${esc(row.title)}</span><span class="d-search-kind">${esc(row.kind)}</span></a></li>`).join('');
    input.setAttribute('aria-activedescendant', rows.length && isOpen() ? `search-option-${active}` : '');
    panel.querySelector('#search-status').textContent = query
        ? (results.length === 1 ? tr('1 resultado', '1 result') : results.length ? tr(`${results.length} resultados`, `${results.length} results`) : tr('Sin resultados', 'No results'))
        : '';
}

function setActive(index) {
    if (!rows.length) return;
    active = (index + rows.length) % rows.length;
    list.querySelectorAll('.d-search-row').forEach((row, position) => row.setAttribute('aria-selected', String(position === active)));
    input.setAttribute('aria-activedescendant', `search-option-${active}`);
    list.querySelector(`#search-option-${active}`)?.scrollIntoView({ block: 'nearest' });
}

function go(index = active) {
    list.querySelector(`#search-option-${index}`)?.click();
}

// Las sugerencias y los resultados se despliegan debajo de la barra (no es una ventana emergente).
function open() {
    if (isOpen()) return;
    panel.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    root.classList.add('is-open');
    draw();
    if (!posts) loadPosts().then(() => { if (isOpen()) draw(); });
}

function close() {
    if (!isOpen()) return;
    panel.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-activedescendant', '');
    root.classList.remove('is-open');
}

// Cierra y deja el foco en la barra, sin que ese foco la vuelva a abrir.
let quiet = false;
function dismiss() {
    close();
    quiet = true;
    input.focus();
    quiet = false;
}

function labels() {
    root.setAttribute('aria-label', tr('Buscar en Solara', 'Search Solara'));
    input.setAttribute('aria-label', tr('Buscar cursos, artículos y páginas', 'Search courses, articles and pages'));
    panel.querySelector('.d-search-hint-text').textContent = tr('para moverte', 'to navigate');
    panel.querySelector('.d-search-close-text').textContent = tr('Cerrar', 'Close');
    panel.querySelector('.d-search-submit-text').textContent = tr('Buscar', 'Search');
    list.setAttribute('aria-label', tr('Sugerencias y resultados', 'Suggestions and results'));
    if (isOpen()) draw();
}

export function setupSearch() {
    const nav = document.querySelector('.d-top .d-nav');
    const menu = nav?.querySelector('#main-navigation');
    if (!menu || document.getElementById('site-search')) return;
    root = document.createElement('div');
    root.className = 'd-search';
    root.id = 'site-search';
    root.setAttribute('role', 'search');
    root.innerHTML = `
        <label class="d-search-field">${searchIcon}
            <input id="search-input" type="search" role="combobox" aria-expanded="false" aria-controls="search-list" aria-autocomplete="list" autocomplete="off" spellcheck="false" enterkeyhint="search">
            <kbd class="d-search-key" aria-hidden="true">/</kbd></label>
        <div class="d-search-panel" id="search-panel" hidden>
            <div class="d-search-head"><p class="d-search-title"></p><img class="d-search-mark" src="./media/solara-flor.png" alt="" width="24" height="24"></div>
            <p class="d-search-empty" hidden></p>
            <ul class="d-search-list" id="search-list" role="listbox"></ul>
            <p class="d-search-status" id="search-status" role="status" aria-live="polite"></p>
            <div class="d-search-foot">
                <span class="d-search-hint" aria-hidden="true"><span class="d-search-arrows">${upIcon}${downIcon}</span><span class="d-search-hint-text"></span></span>
                <button class="d-search-close" type="button"><span class="d-search-close-text"></span><kbd>Esc</kbd></button>
                <button class="d-search-submit" type="button"><span class="d-search-submit-text"></span><span class="d-search-enter" aria-hidden="true">${enterIcon}</span></button>
            </div>
        </div>`;
    // Justo después de Cursos · Blog · Organizaciones, ocupando el espacio libre del encabezado.
    menu.after(root);
    input = root.querySelector('#search-input');
    panel = root.querySelector('#search-panel');
    list = root.querySelector('#search-list');
    labels();
    document.addEventListener('solara:language', labels);
    // La barra cambia de ancho con la ventana, y la letra, con los ajustes de accesibilidad.
    fitPlaceholder(input, () => [tr('Busca cursos, artículos o temas', 'Search courses, articles or topics'), tr('Buscar', 'Search')]);

    input.addEventListener('focus', () => { if (!quiet) open(); });
    input.addEventListener('click', open);
    input.addEventListener('pointerenter', () => { if (!posts) loadPosts(); }, { once: true });
    // Se va llenando mientras se escribe.
    input.addEventListener('input', () => { active = 0; if (isOpen()) draw(); else open(); });
    // Escape cierra desde cualquier parte del buscador, también desde los botones de abajo.
    root.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (isOpen()) { event.preventDefault(); event.stopPropagation(); dismiss(); }
        else if (input.value) input.value = '';
    });
    input.addEventListener('keydown', (event) => {
        if (!isOpen() && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) { event.preventDefault(); open(); return; }
        if (event.key === 'ArrowDown') { event.preventDefault(); setActive(active + 1); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(active - 1); }
        else if (event.key === 'Enter') { event.preventDefault(); go(); }
        // Con la barra vacía, el número elige la sugerencia (como en la referencia).
        else if (!input.value && /^[1-9]$/.test(event.key) && Number(event.key) <= rows.length) { event.preventDefault(); go(Number(event.key) - 1); }
    });
    // «/» lleva a la barra desde cualquier parte, menos mientras se escribe en un campo.
    document.addEventListener('keydown', (event) => {
        if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        event.preventDefault();
        input.focus();
    });
    list.addEventListener('pointermove', (event) => {
        const row = event.target.closest('.d-search-row');
        if (row) setActive([...list.querySelectorAll('.d-search-row')].indexOf(row));
    });
    // El clic en una fila no quita el foco de la barra antes de tiempo.
    panel.addEventListener('mousedown', (event) => { if (!event.target.closest('button')) event.preventDefault(); });
    // Al elegir una fila se cierra la lista; el enlace sigue su camino (o abre «Escríbenos»).
    list.addEventListener('click', (event) => { if (event.target.closest('.d-search-row')) close(); });
    panel.querySelector('.d-search-submit').addEventListener('click', () => go());
    panel.querySelector('.d-search-close').addEventListener('click', dismiss);
    // Clic fuera o foco fuera de la barra: se cierra.
    document.addEventListener('pointerdown', (event) => { if (isOpen() && !root.contains(event.target)) close(); });
    root.addEventListener('focusout', (event) => { if (!root.contains(event.relatedTarget)) close(); });
}
