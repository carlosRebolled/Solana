// Página «Organizaciones»: el recorrido por pasos, los cursos del catálogo, el resumen para quien aprueba la compra y el plan que se
// lleva al formulario (que es de org-form.js). Sin JavaScript se ven los cuatro pasos y los planes.
import { courses, isForSale, pageHref, saleState } from './data.js';
import { courseText, esc, lang, onLanguage, tr } from './ui.js';
import { photoAttrs } from './photos.js';
import './org-carousel.js';

const tour = document.getElementById('org-tour');
const list = document.getElementById('org-courses');
const copy = document.getElementById('org-copy');
const byYear = () => document.getElementById('org-pay-year').checked;

// Pestañas: con clic, flechas, Inicio y Fin.
const tabs = [...tour.querySelectorAll('[role="tab"]')];
function open(tab, focus = false) {
    for (const each of tabs) {
        const on = each === tab;
        each.setAttribute('aria-selected', String(on));
        each.tabIndex = on ? 0 : -1;
        document.getElementById(each.getAttribute('aria-controls')).classList.toggle('is-on', on);
    }
    if (focus) tab.focus();
}
tour.classList.add('is-ready');
open(tabs[0]);
tour.addEventListener('click', ({ target }) => { const tab = target.closest('[role="tab"]'); if (tab) open(tab); });
tour.addEventListener('keydown', (event) => {
    const at = tabs.indexOf(event.target);
    if (at < 0) return;
    const next = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    open(tabs[(next + tabs.length) % tabs.length], true);
});

// Primero lo que ya se puede tomar.
const stateOf = (course) => (!isForSale(course) ? tr('Próximamente', 'Coming soon') : saleState(course) === 'presale' ? tr('Abre pronto', 'Opens soon') : tr('Abierto', 'Open now'));
const rank = (course) => (!isForSale(course) ? 2 : saleState(course) === 'presale' ? 1 : 0);
function drawCourses() {
    // Ocho como máximo (dos filas); los demás están en el catálogo, con «Ver los cursos».
    const shown = courses.filter((course) => !course.archived).sort((a, b) => rank(a) - rank(b)).slice(0, 8);
    // Los primeros van al doble de ancho, los justos para que la última fila de cuatro quede completa.
    const wide = (4 - shown.length % 4) % 4;
    list.innerHTML = shown
        .map((course, index) => `<li${index < wide ? ' class="is-wide"' : ''}><a href="${esc(pageHref('course', course.id, lang()))}"${rank(course) ? '' : ' data-open'}><img ${photoAttrs(course.image, index < wide ? '(min-width: 1025px) 50vw, 100vw' : '(min-width: 1025px) 25vw, (min-width: 640px) 50vw, 100vw')} alt="" loading="lazy"><span class="org-course-state">${stateOf(course)}</span><strong>${esc(courseText(course).title)}</strong></a></li>`).join('');
}
onLanguage(drawCourses);
drawCourses();

// El certificado de la muestra lo dibuja el mismo código del real, con su marca «sin validez», cuando el carrusel está por verse.
const paper = document.getElementById('org-diploma');
let turn = 0;
async function drawPaper() {
    const mine = ++turn;
    try {
        const { drawDiploma } = await import('./diploma.js');
        const course = courses.find((item) => item.id === 'campo') ?? courses[0];
        const canvas = document.createElement('canvas');
        await drawDiploma({ language: lang(), name: 'Hannah Reed', title: courseText(course).title, lessons: course.lessons.length, issuedAt: new Date().toISOString(), folio: 'SFS-XXXX-XXXX', state: 'demo' }, { canvas, pixels: 1400 });
        if (mine !== turn) return; // cambió el idioma mientras se dibujaba
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', tr('Ejemplo de un certificado de Solara, con el nombre, el curso, la fecha y el folio', 'Sample Solara certificate with the name, the course, the date and the number'));
        paper.replaceChildren(canvas);
    } catch { paper.remove(); } // sin el dibujo no queda un hueco
}
new IntersectionObserver(([entry], watch) => {
    if (!entry.isIntersecting) return;
    watch.disconnect();
    onLanguage(drawPaper);
    drawPaper();
}, { rootMargin: '600px' }).observe(document.getElementById('org-deck'));

// Un resumen corto, con los precios que se ven en la página, para pegar en un correo a la junta o a finanzas.
const seen = (node) => node.textContent.replace(/\s+/g, ' ').trim();
function brief() {
    const pay = byYear() ? 'year' : 'quarter';
    const plans = [...document.querySelectorAll('.org-plan')].map((plan) => `- ${seen(plan.querySelector('h3'))}: ${seen(plan.querySelector(`.org-price[data-pay="${pay}"]`))}. ${seen(plan.querySelector('.org-points li'))}. ${seen(plan.querySelector(`.org-bill[data-pay="${pay}"]`))}.`);
    return [tr('Solara para equipos de campamentos y educación al aire libre', 'Solara for camps and outdoor education teams'), '',
        tr('Qué es: cursos en línea para el personal, con un espacio para asignarlos, seguir el avance y guardar los registros, y personas que orientan a la organización.', 'What it is: online courses for staff, with one space to assign them, follow progress and keep records, plus people who guide the organization.'), '',
        tr('Qué resuelve: cada temporada entra personal nuevo y la inducción vuelve a empezar. Con Solara la ruta de cursos se queda en el campamento aunque la gente se vaya, y se ve quién terminó y quién va atrasado.', 'What it solves: every season brings new staff and orientation starts over. With Solara the course track stays with the camp even when people leave, and you can see who finished and who is behind.'), '',
        tr('Planes:', 'Plans:'), ...plans, '',
        tr('Cómo empezar: un piloto de 90 días, con hasta 15 personas y 20 % menos que el plan elegido. No se renueva solo.', 'How to start: a 90-day pilot, for up to 15 people and 20% less than the chosen plan. It does not renew by itself.'),
        tr('No es una acreditación oficial ni garantiza el cumplimiento de normas de seguridad.', 'It is not an official accreditation and does not guarantee compliance with safety rules.'), '', location.href.split('#')[0]].join('\n');
}
copy.addEventListener('click', async () => {
    const status = document.getElementById('org-copy-status');
    try {
        await navigator.clipboard.writeText(brief());
        status.textContent = tr('Copiado. Pégalo en un correo.', 'Copied. Paste it into an email.');
    } catch {
        status.textContent = tr('Tu navegador no dejó copiar. Comparte la dirección de esta página.', 'Your browser didn’t allow copying. Share this page’s address instead.');
    }
});

// «Preguntar por Professional»: el plan y la forma de pago llegan escritos en la nota, y se pueden borrar. Va antes que org-form.js
// (fase de captura) para que el borrador ya los lleve.
let written = '';
document.addEventListener('click', ({ target }) => {
    const plan = target.closest('[data-org-plan]')?.dataset.orgPlan;
    const note = document.querySelector('#org-form [name="note"]');
    if (!plan || (note.value && note.value !== written)) return;
    const pay = byYear() ? tr('por año', 'by year') : tr('por trimestre', 'by quarter');
    note.value = written = `${tr('Nos interesa el plan', 'We’re interested in the plan')} ${plan}, ${pay}.`;
}, true);

// El resumen de una página de cada plan, para quien tiene que aprobarlo. Se arma al pedirlo, con el período elegido arriba.
document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-org-paper]');
    if (!button || button.disabled) return;
    const status = document.getElementById('org-paper-status');
    button.disabled = true;
    status.textContent = tr('Creando el PDF…', 'Creating the PDF…');
    try {
        const [{ planPaper }, { statementPdf }, { saveFile }] = await Promise.all([import('./organization-papers.js'), import('./statements.js'), import('./save-file.js')]);
        const every = document.querySelector('[name="org-pay"]:checked')?.value ?? 'quarter';
        saveFile(await statementPdf({ language: lang(), page: (page, total) => tr(`Página ${page} de ${total}`, `Page ${page} of ${total}`), ...planPaper(button.dataset.orgPaper, every) }), `solara-${button.dataset.orgPaper}.pdf`);
        status.textContent = tr('Descargado.', 'Downloaded.');
    } catch { status.textContent = tr('No se pudo crear el archivo. Vuelve a intentarlo.', 'The file could not be created. Please try again.'); } finally { button.disabled = false; }
});
