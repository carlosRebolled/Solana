// Página «Organizaciones»: el recorrido por pasos, los cursos del catálogo, el resumen para quien aprueba la compra y el plan que se
// lleva al formulario (que es de org-form.js). Sin JavaScript se ven los cuatro pasos y los planes.
import { courses, isForSale, pageHref, saleState } from './data.js';
import { courseText, esc, lang, onLanguage, tr } from './ui.js';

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
    list.innerHTML = courses.filter((course) => !course.archived).sort((a, b) => rank(a) - rank(b))
        .map((course) => `<li><a href="${esc(pageHref('course', course.id, lang()))}"${rank(course) ? '' : ' data-open'}><strong>${esc(courseText(course).title)}</strong><span>${stateOf(course)}</span></a></li>`).join('');
}
onLanguage(drawCourses);
drawCourses();

// Un resumen corto, con los precios que se ven en la página, para pegar en un correo a la junta o a finanzas.
const seen = (node) => node.textContent.replace(/\s+/g, ' ').trim();
function brief() {
    const pay = byYear() ? 'year' : 'quarter';
    const plans = [...document.querySelectorAll('.org-plan')].map((plan) => `- ${seen(plan.querySelector('h3'))}: ${seen(plan.querySelector(`.org-price[data-pay="${pay}"]`))}. ${seen(plan.querySelector('.org-points li'))}. ${seen(plan.querySelector(`.org-bill[data-pay="${pay}"]`))}.`);
    return [tr('Solara para equipos de campamentos y educación al aire libre', 'Solara for camps and outdoor education teams'), '',
        tr('Qué es: cursos en línea para el personal, con un espacio para asignarlos, seguir el avance y guardar los registros, y personas que orientan a la organización.', 'What it is: online courses for staff, with one space to assign them, follow progress and keep records, plus people who guide the organization.'), '',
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
