// Materiales (#materiales): las guías y los archivos que el equipo puso en las clases de los cursos de la persona, y una hoja
// de campo para imprimir. Solo lo que existe: si un curso no tiene nada, se dice.
import { englishCourses } from './data.js';
import { $, tr, lang, esc } from './ui.js';
import { fileSize, lessonsClosed } from './lesson-content.js';
import { saveFile } from './save-file.js';
import { count, emptyBox } from './campus-kit.js';
import { plate } from './campus-plate.js';

// Tipos por extensión (las que acepta el panel: LESSON_FILE_TYPES en server/src/requests/uploads.js).
const TYPES = [
    ['guide', () => tr('Guías de clase', 'Lesson guides'), []], ['pdf', () => 'PDF', ['pdf']],
    ['document', () => tr('Documentos', 'Documents'), ['doc', 'docx', 'odt', 'txt']], ['table', () => tr('Hojas de cálculo', 'Spreadsheets'), ['xls', 'xlsx', 'ods', 'csv']],
    ['slides', () => tr('Presentaciones', 'Slides'), ['ppt', 'pptx']], ['image', () => tr('Imágenes', 'Images'), ['jpg', 'jpeg', 'png']], ['other', () => tr('Otros archivos', 'Other files'), ['zip']]
];
const extension = (name) => String(name).split('.').pop().toLowerCase();
const typeOf = (name) => TYPES.find(([, , list]) => list.includes(extension(name)))?.[0] ?? 'other';
const plain = (value) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

let tools = null;
let filter = { q: '', type: 'all' };

// La guía «Para practicar» de una clase, solo si la escribió el equipo (un paso por línea). Sin versión en inglés, la de español.
function guideOf(course, index) {
    const english = lang() === 'en' ? englishCourses[course.id]?.[2]?.[index]?.[2] : '';
    const text = english || course.lessons[index]?.[2] || '';
    return { steps: text.split('\n').map((line) => line.trim()).filter(Boolean), language: lang() === 'en' && !english ? 'es' : '' };
}
export function courseMaterials(items) {
    return items.map((item) => {
        const closed = lessonsClosed(item.course);
        return {
            item, closed,
            list: item.text.lessons.flatMap(([title], index) => {
                const guide = guideOf(item.course, index);
                const base = { lesson: index, lessonTitle: title };
                return [
                    ...(guide.steps.length ? [{ ...base, type: 'guide', name: `${tr('Guía', 'Guide')}: ${title}`, ...guide }] : []),
                    ...(item.course.files?.[index] ?? []).map((file) => ({ ...base, type: typeOf(file.name), name: file.name, size: file.size, id: file.id }))
                ];
            })
        };
    });
}

function entry(material, { item, closed }) {
    const { icon } = tools;
    const lesson = `<a class="mat-lesson" href="#curso/${encodeURIComponent(item.id)}/${material.lesson + 1}">${tr('Clase', 'Lesson')} ${material.lesson + 1} · ${esc(material.lessonTitle)}</a>`;
    if (material.type === 'guide') {
        return `<li class="mat-row"><span class="mat-icon">${icon('notes')}</span><div><details class="mat-guide"><summary><strong>${esc(material.name)}</strong></summary><ol${material.language ? ` lang="${material.language}"` : ''}>${material.steps.map((step) => `<li>${esc(step)}</li>`).join('')}</ol></details><small>${lesson}</small></div></li>`;
    }
    const size = Number.isFinite(material.size) && material.size > 0 ? ` · ${fileSize(material.size)}` : '';
    return `<li class="mat-row"><span class="mat-icon">${icon(material.type === 'image' ? 'photo' : 'doc')}</span><div><strong>${esc(material.name)}</strong><small>${lesson}<span class="muted solo-amplio"> · ${esc(extension(material.name).toUpperCase())}${size}</span><span class="muted solo-celular">${esc(extension(material.name).toUpperCase())}${size}</span></small></div>
        ${closed ? '' : `<a class="btn btn-outline btn-small" href="./api/lesson-files/${encodeURIComponent(material.id)}" download>${icon('download')} ${tr('Descargar', 'Download')}<span class="sr-only">: ${esc(material.name)}</span></a>`}</li>`;
}
const matches = (material, title) => (filter.type === 'all' || material.type === filter.type) && plain(filter.q).split(/\s+/).every((word) => plain(`${material.name} ${material.lessonTitle} ${title}`).includes(word));

function results(items) {
    const courses = courseMaterials(items);
    const all = courses.flatMap((course) => course.list);
    if (!all.length) return '';
    const filtering = Boolean(filter.q.trim()) || filter.type !== 'all';
    const groups = courses.map((course) => ({ ...course, shown: course.list.filter((material) => matches(material, course.item.text.title)) })).filter((course) => course.shown.length || !filtering)
        // Primero los cursos que tienen algo para descargar.
        .sort((a, b) => Boolean(b.shown.length) - Boolean(a.shown.length));
    const total = groups.reduce((sum, course) => sum + course.shown.length, 0);
    return `<p class="campus-count" role="status">${filtering ? tr(`${count(total, 'material encontrado', 'materiales encontrados')} de ${all.length}`, `${count(total, '', '', 'item', 'items')} found out of ${all.length}`) : count(total, 'material', 'materiales', 'item', 'items')}</p>
        ${total ? groups.map((course) => `<section class="campus-box" aria-labelledby="mat-${esc(course.item.id)}"><div class="campus-section-head is-tight"><h2 id="mat-${esc(course.item.id)}">${esc(course.item.text.title)}</h2></div>
            ${course.shown.length ? `<ul class="mat-list">${course.shown.map((material) => entry(material, course)).join('')}</ul>` : `<p class="muted cal-none">${tr('Este curso no tiene guías ni archivos para descargar.', 'This course has no guides or files to download.')}</p>`}
            ${course.closed && course.shown.some((material) => material.id) ? `<p class="muted cal-none">${tr('Los archivos se podrán descargar cuando abran las clases.', 'You will be able to download the files when the lessons open.')}</p>` : ''}</section>`).join('')
        : `<div class="campus-empty is-row"><p>${tr('Ningún material coincide con tu búsqueda.', 'No materials match your search.')}</p><button class="btn btn-outline btn-small" type="button" data-mat-clear>${tr('Quitar filtros', 'Clear filters')}</button></div>`}`;
}
function chips(items) {
    const all = courseMaterials(items).flatMap((course) => course.list);
    const present = TYPES.map(([id, name]) => [id, name(), all.filter((material) => material.type === id).length]).filter(([, , total]) => total);
    return [['all', tr('Todo', 'All'), all.length], ...present].map(([id, label, total]) => `<button type="button" data-mat-type="${id}" aria-pressed="${filter.type === id}">${label} <span>${total}</span></button>`).join('');
}

// Lo que trae la hoja, a la altura en que está dibujado (field-sheet.js).
const SHEET_PARTS = [
    [14, () => tr('Fecha, lugar y clima', 'Date, place and weather'), () => tr('Antes de empezar a mirar', 'Before you start looking')],
    [40, () => tr('Lo que observé', 'What I observed'), () => tr('Lo que cualquiera vería, aparte de tus ideas', 'What anyone would see, apart from your ideas')],
    [72, () => tr('Croquis', 'Sketch'), () => tr('Con el norte y medidas aproximadas', 'With north and rough measurements')],
    [90, () => tr('Una pregunta', 'One question'), () => tr('Para la próxima visita', 'For the next visit')]
];
export function materialsView(items) {
    const { icon } = tools;
    const some = courseMaterials(items).some((course) => course.list.length);
    const next = items.find((item) => item.next >= 0 && !lessonsClosed(item.course));
    return `<div class="campus-page-head"><h1 id="view-title">${tr('Materiales', 'Materials')}</h1>
            <p class="campus-sub">${tr('Las guías y los archivos de todas tus clases en un solo lugar.', 'The guides and files from all your lessons in one place.')}</p></div>
        <section class="campus-box mat-sheet" aria-labelledby="mat-sheet-title"><div class="mat-sheet-grid"><div class="mat-sheet-text">${some || items.length ? plate('arenal') : ''}<h2 id="mat-sheet-title">${tr('Hoja de campo', 'Field sheet')}</h2>
                <p class="campus-sub">${tr('Una página para imprimir y llevar a tu próxima salida: lugar, clima, lo que observaste, tus ideas y un croquis.', 'A one-page sheet to print and take on your next outing: place, weather, what you observed, your ideas and a sketch.')}</p>
                <p class="cal-actions"><button class="btn btn-primary btn-small" type="button" id="field-sheet-pdf">${icon('download')} ${tr('Descargar PDF', 'Download PDF')}</button><button class="btn btn-outline btn-small" type="button" data-out-blank>${icon('printer')} ${tr('Imprimir', 'Print')}</button></p>
                <p class="mat-sheet-links"><a class="campus-more" href="./articulo.html?post=cuaderno-de-campo">${tr('Cómo llenarla', 'How to fill it in')} ${icon('arrow')}</a>
                    <a class="campus-more" href="#salidas">${tr('Llenarla en el campus: Mis salidas', 'Fill it in on campus: My outings')} ${icon('arrow')}</a></p></div>
            <div class="mat-sheet-stage"><canvas id="field-sheet" width="425" height="550" aria-hidden="true"></canvas>
                <ul>${SHEET_PARTS.map(([at, name, about]) => `<li style="--at:${at}%"><strong>${name()}</strong><span>${about()}</span></li>`).join('')}</ul></div></div></section>
        ${some ? `<div class="mat-filters"><label class="mat-search"><span class="sr-only">${tr('Buscar en los materiales', 'Search the materials')}</span>${icon('search')}<input id="mat-q" type="search" enterkeyhint="search" autocomplete="off" maxlength="80" value="${esc(filter.q)}" placeholder="${tr('Buscar por nombre, clase o curso', 'Search by name, lesson or course')}"></label>
            <div class="campus-chips" role="group" aria-label="${tr('Filtrar por tipo', 'Filter by type')}" id="mat-types">${chips(items)}</div></div>
        <div id="mat-results" class="uni-stack">${results(items)}</div>`
        : items.length ? emptyBox(tr('Tus cursos todavía no tienen guías ni archivos. Cuando el equipo agregue uno a una clase, aparecerá aquí.', 'Your courses have no guides or files yet. When the team adds one to a lesson, it will show up here.'), next ? `#curso/${encodeURIComponent(next.id)}/${next.next + 1}` : '#cursos', next ? tr('Seguir con mis clases', 'Continue my lessons') : tr('Ver mis cursos', 'View my courses'))
            : emptyBox(tr('Aquí se juntan las guías y los archivos de tus clases. Matricúlate en un curso para verlos.', 'The guides and files from your lessons are gathered here. Enroll in a course to see them.'), '#catalogo', tr('Ver el catálogo', 'View the catalog'), 'corcovado')}`;
}
export async function paintFieldSheet() {
    const canvas = $('field-sheet');
    if (!canvas) return;
    const { drawFieldSheet } = await import('./field-sheet.js');
    if (canvas.isConnected) await drawFieldSheet({ language: lang(), canvas, pixels: Math.round((canvas.clientWidth || 200) * Math.min(3, Math.max(1, devicePixelRatio || 1))) });
}

export function setupMaterials(shared) {
    tools = shared;
    const refresh = () => { $('mat-results').innerHTML = results(tools.items()); for (const button of $('mat-types').children) button.setAttribute('aria-pressed', String(button.dataset.matType === filter.type)); };
    document.addEventListener('input', (event) => { if (event.target.id === 'mat-q') { filter.q = event.target.value; refresh(); } });
    document.addEventListener('click', async (event) => {
        const type = event.target.closest('[data-mat-type]');
        if (type) { filter.type = type.dataset.matType; refresh(); }
        if (event.target.closest('[data-mat-clear]')) { filter = { q: '', type: 'all' }; $('mat-q').value = ''; refresh(); $('mat-q').focus(); }
        const button = event.target.closest('#field-sheet-pdf');
        if (!button || button.getAttribute('aria-busy') === 'true') return;
        button.setAttribute('aria-busy', 'true');
        try {
            const { fieldSheetPdf } = await import('./field-sheet.js');
            saveFile(await fieldSheetPdf(lang()), tr('solara-hoja-de-campo.pdf', 'solara-field-sheet.pdf'));
            tools.toast(tr('Hoja de campo descargada en PDF.', 'Field sheet downloaded as a PDF.'), { tone: 'done' });
        } catch {
            tools.toast(tr('No se pudo crear el archivo. Vuelve a intentarlo.', 'The file could not be created. Please try again.'), { tone: 'error' });
        } finally { button.removeAttribute('aria-busy'); }
    });
}
