// 16–18 · Catálogo: filtros sincronizados con la URL y cursos agrupados por escuela.
import { courses, schools, paths, findCourse, findPath } from './data.js';
import { $, t, tr, esc, courseText, levelText, onLanguage } from './ui.js';
import { courseRow } from './edu.js';
import { readFavorites, signedIn } from './favorites.js';
import { trail, pathCourses, schoolHeader, schoolTiles } from './catalog-guide.js';
import { publishedPosts } from './post-list.js';
import { clearField, popNumber } from './feel.js';

// El formulario solo filtra en la página: Enter no debe recargarla.
document.getElementById('catalog-filters')?.addEventListener('submit', (event) => event.preventDefault());

const phone = matchMedia('screen and (max-width: 640px)');
const normalize = (value) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const fields = { q: 'catalog-search', escuela: 'catalog-school', ruta: 'catalog-path', nivel: 'catalog-level' };

function readUrl() {
    const query = new URLSearchParams(location.search);
    for (const [key, id] of Object.entries(fields)) $(id).value = query.get(key) ?? '';
    $('catalog-samples').checked = query.get('muestra') === '1';
    $('catalog-favorites').checked = query.get('favoritos') === '1';
}

function writeUrl() {
    const query = new URLSearchParams();
    for (const [key, id] of Object.entries(fields)) if ($(id).value) query.set(key, $(id).value);
    if ($('catalog-samples').checked) query.set('muestra', '1');
    if ($('catalog-favorites').checked) query.set('favoritos', '1');
    const next = `${location.pathname}${query.size ? `?${query}` : ''}`;
    if (next !== `${location.pathname}${location.search}`) history.replaceState(null, '', next);
}

const listed = courses.filter((course) => !course.archived);
// Escuelas que todavía no tienen ningún curso: se ofrecen igual, marcadas «Próximamente».
const openFirst = (a, b) => Number(b.sample) - Number(a.sample); // primero los que ya tienen clases
const comingSoon = (school) => !listed.some((course) => course.topic === school.topic);

function renderOptions() {
    const keep = { school: $('catalog-school').value, path: $('catalog-path').value };
    $('catalog-school').innerHTML = `<option value="">${tr('Todas las escuelas', 'All schools')}</option>${schools.map((school) => `<option value="${school.id}">${esc(t(school.title))}${comingSoon(school) ? ` · ${tr('Próximamente', 'Coming soon')}` : ''}</option>`).join('')}`;
    $('catalog-path').innerHTML = `<option value="">${tr('Todas las rutas', 'All paths')}</option>${paths.map((path) => `<option value="${path.id}">${esc(t(path.title))}</option>`).join('')}`;
    $('catalog-level').innerHTML = `<option value="">${tr('Todos los niveles', 'All levels')}</option><option value="Inicial">${levelText('Inicial')}</option><option value="Intermedio">${levelText('Intermedio')}</option>${listed.some((course) => course.level === 'Avanzado') ? `<option value="Avanzado">${levelText('Avanzado')}</option>` : ''}`;
    $('catalog-school').value = keep.school;
    $('catalog-path').value = keep.path;
}

// Artículos para la cabecera de una escuela sin cursos: se piden la primera vez que hacen falta.
let posts = null;
function readPosts() {
    if (posts) return posts;
    posts = [];
    publishedPosts().then((list) => { posts = list; if (list.length) render(); });
    return posts;
}

function render() {
    const term = normalize($('catalog-search').value.trim());
    const schoolId = $('catalog-school').value;
    const pathId = $('catalog-path').value;
    const level = $('catalog-level').value;
    const samples = $('catalog-samples').checked;
    const favorites = $('catalog-favorites').checked ? readFavorites() : null;
    const path = findPath(pathId);
    const matching = courses.filter((course) => {
        const text = courseText(course);
        return !course.archived && (!schoolId || schools.find((school) => school.id === schoolId)?.topic === course.topic)
            && (!path || path.courses.includes(course.id))
            && (!level || course.level === level)
            && (!samples || course.sample)
            && (!favorites || favorites.has(course.id))
            && (!term || normalize(`${course.title} ${course.description} ${text.title} ${text.description}`).includes(term));
    });
    const active = term || schoolId || pathId || level || samples || favorites;
    $('catalog-reset').disabled = !active;
    // El botón dice cuántos hay puestos de los que guarda: el buscador, y en la computadora también la escuela, siempre están a la vista.
    const used = [phone.matches && schoolId, pathId, level, samples, favorites].filter(Boolean).length;
    // Recién publicado, el navegador puede tener guardada por unos minutos la página anterior, sin este botón.
    if ($('catalog-toggle')) {
        $('catalog-toggle').textContent = `${phone.matches ? tr('Filtros', 'Filters') : tr('Más filtros', 'More filters')}${used ? ` (${used})` : ''}`;
        $('catalog-toggle').classList.toggle('is-used', used > 0);
    }
    if ($('catalog-done')) $('catalog-done').textContent = matching.length ? tr(`Ver ${matching.length} ${matching.length === 1 ? 'curso' : 'cursos'}`, `View ${matching.length} ${matching.length === 1 ? 'course' : 'courses'}`) : tr('Cerrar los filtros', 'Close filters');
    if (!$('catalog-count').firstElementChild) $('catalog-count').innerHTML = '<span></span> <span></span>';
    const [amount, noun] = $('catalog-count').children;
    popNumber(amount, String(matching.length));
    noun.textContent = matching.length === 1 ? tr('curso', 'course') : tr('cursos', 'courses');
    // «Acceso inmediato…» no aplica si no hay ningún curso a la vista.
    document.querySelector('.cat-access').hidden = !matching.length;
    writeUrl();

    // Arriba de la lista: la cabecera de la escuela elegida o el sendero de la ruta (sin filtros, la primera que tenga camino).
    const school = schools.find((entry) => entry.id === schoolId);
    const trails = paths.filter((entry) => pathCourses(entry).length > 1);
    const shownPath = path ?? (active ? null : trails[0]);
    $('catalog-guide').innerHTML = school ? schoolHeader(school, comingSoon(school) ? readPosts() : []) : shownPath ? trail(shownPath, trails.filter((entry) => entry !== shownPath)) : '';
    // Lo elegido (una ruta o una escuela) va antes que sus cursos; la ruta que solo se sugiere, después.
    if (path || school) $('catalog-results').before($('catalog-guide')); else $('catalog-results').after($('catalog-guide'));
    $('catalog-guide').querySelector('.cat-school-photo img')?.addEventListener('error', (event) => event.target.parentElement.remove(), { once: true });
    $('catalog-schools').innerHTML = !active || school || !matching.length ? schoolTiles(school) : '';
    // La escuela todavía no tiene cursos: su cabecera ya lo dice, no hace falta otro aviso.
    if (school && comingSoon(school)) { $('catalog-results').innerHTML = ''; return; }

    if (!matching.length) {
        const none = favorites && !signedIn()
            ? `${tr('Inicia sesión para ver tus favoritos.', 'Sign in to see your favorites.')} <a href="./login.html?volver=${encodeURIComponent('./catalogo.html?favoritos=1')}">${tr('Iniciar sesión', 'Sign in')}</a>`
            : favorites && !favorites.size
            ? tr('Todavía no tienes favoritos. Toca el corazón de un curso para guardarlo aquí.', 'You have no favorites yet. Tap the heart on a course to save it here.')
            : term ? esc(tr(`No encontramos cursos sobre «${$('catalog-search').value.trim()}»${used || schoolId ? ' con estos filtros' : ''}.`, `We found no courses about “${$('catalog-search').value.trim()}”${used || schoolId ? ' with these filters' : ''}.`))
            : tr('No hay cursos con estos filtros.', 'No courses match these filters.');
        $('catalog-results').innerHTML = `<div class="empty-state cat-empty"><p>${none}</p>
            <button class="cat-reset" type="button" data-reset>${term && !used && !schoolId ? tr('Ver todos los cursos', 'View all courses') : tr('Quitar filtros', 'Clear filters')}</button>
            ${favorites ? '' : `<a class="cat-more" href="./#escribenos" data-open-help data-help-topic="cursos">${tr('Cuéntanos qué quieres aprender', 'Tell us what you want to learn')}</a>`}</div>`;
        return;
    }
    // Con una ruta elegida, se respeta su orden; si no, se agrupa por escuela.
    if (path) {
        $('catalog-results').innerHTML = `<section class="course-section cat-group">${school ? '' : `<div class="cat-group-head"><h2>${tr('Cursos de la ruta', 'Courses in this path')}</h2></div>`}
            <div class="course-row-grid">${path.courses.map(findCourse).filter((course) => matching.includes(course)).map((course) => courseRow(course, { pathId: path.id })).join('')}</div></section>`;
        return;
    }
    // Con una escuela elegida, su nombre ya está en la cabecera.
    if (school) {
        $('catalog-results').innerHTML = `<section class="course-section cat-group" aria-labelledby="school-title"><div class="course-row-grid">${matching.sort(openFirst).map((course) => courseRow(course)).join('')}</div></section>`;
        return;
    }
    $('catalog-results').innerHTML = schools.map((school) => {
        const list = matching.filter((course) => course.topic === school.topic).sort(openFirst);
        if (!list.length) return '';
        return `<section class="course-section cat-group" aria-labelledby="group-${school.id}">
            <div class="cat-group-head"><h2 id="group-${school.id}">${school.logo ? `<img class="cat-school-logo" src="${esc(school.logo)}" alt="" width="40" height="40" loading="lazy">` : ''}${esc(t(school.title))}</h2><a class="cat-more" href="${`./catalogo.html?escuela=${school.id}`}">${tr('Ver escuela', 'View school')} <span aria-hidden="true">→</span></a></div>
            <div class="course-row-grid">${list.map((course) => courseRow(course)).join('')}</div>
        </section>`;
    }).join('');
}

function reset() {
    for (const id of Object.values(fields)) $(id).value = '';
    $('catalog-samples').checked = false;
    $('catalog-favorites').checked = false;
    render();
    // En el celular, enfocar el buscador abriría el teclado encima de los cursos que acaban de volver.
    $(phone.matches ? 'catalog-toggle' : 'catalog-search')?.focus();
}

const schoolField = document.querySelector('.cat-field.is-school');
// En la computadora: buscador, escuela, «Más filtros» y «Limpiar», y debajo lo que se abre. En el celular, «Filtros» va junto al buscador y
// «Limpiar» al final, al lado de «Ver N cursos». Se mueven de verdad, para que el tabulador y el lector de pantalla lleguen en el mismo
// orden en que se ve.
const place = () => {
    const [toggle, reset] = [$('catalog-toggle'), $('catalog-reset')];
    if (phone.matches) { if (toggle) schoolField.before(toggle); $('catalog-done')?.before(reset); }
    else schoolField.after(...[toggle, reset].filter(Boolean));
};
place();
phone.addEventListener('change', () => { place(); render(); });

function showFilters(open) {
    const shown = $('catalog-filters').classList.toggle('is-open', open);
    $('catalog-toggle')?.setAttribute('aria-expanded', String(shown));
}

readUrl();
// En la computadora, si ya hay uno puesto de los que están guardados, se abren para que se vea cuál es. Sin el botón, siempre.
if (!$('catalog-toggle') || (!phone.matches && ['ruta', 'nivel', 'muestra', 'favoritos'].some((key) => new URLSearchParams(location.search).has(key)))) showFilters(true);
onLanguage(() => {
    renderOptions();
    readUrl();
    render();
});
// Al quitar un favorito con el filtro puesto, el curso sale de la lista.
document.addEventListener('solara:favorites', () => { if ($('catalog-favorites').checked) render(); });
for (const id of [...Object.values(fields), 'catalog-samples', 'catalog-favorites']) $(id).addEventListener(id === 'catalog-search' ? 'input' : 'change', render);
$('catalog-reset').addEventListener('click', reset);
$('catalog-toggle')?.addEventListener('click', () => showFilters());
$('catalog-clear')?.addEventListener('click', () => clearField($('catalog-search')));
// Al cerrar los filtros la página se acorta: se vuelve al buscador, con los cursos justo debajo.
$('catalog-done')?.addEventListener('click', () => {
    showFilters(false);
    $('catalog-toggle').focus({ preventScroll: true });
    $('catalog-filters').scrollIntoView({ block: 'start', behavior: 'instant' });
});
$('catalog-results').addEventListener('click', (event) => { if (event.target.closest('[data-reset]')) reset(); });
