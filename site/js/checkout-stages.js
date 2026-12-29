// Dos momentos de la página de pago en los que no hay nada que pagar: el carrito vacío (se elige un curso ahí mismo) y los pagos
// apagados (se deja el correo para saber cuándo abren). Los decide pago.js; aquí van sus dibujos y el envío del aviso.
import { courses, isForSale, saleState } from './data.js';
import { tr, esc, courseText, levelText, saleLabel, salePrice, notifiedCourses, markNotified } from './ui.js';
import { hasAccess } from './entitlements.js';
import { photoAttrs } from './photos.js';
import { launchText } from './course-sale.js';
import { api } from './backend.js';

// ---------- Carrito vacío ----------

function pick(course) {
    const { title, description } = courseText(course);
    const lessons = course.lessons?.length ?? 0;
    const facts = [levelText(course.level), lessons && tr(`${lessons} ${lessons === 1 ? 'clase' : 'clases'}`, `${lessons} ${lessons === 1 ? 'lesson' : 'lessons'}`)].filter(Boolean);
    const opens = saleState(course) === 'presale' && course.launchDate ? tr(`Las clases abren el ${launchText(course.launchDate, 'es')}`, `Lessons open ${launchText(course.launchDate, 'en')}`) : '';
    return `<li class="co-pick">
        <img ${photoAttrs(course.image, '(max-width: 680px) 84vw, 520px')} alt="" width="640" height="360">
        <div class="co-pick-copy">
            <p class="co-pick-top"><span class="co-pick-state" data-state="${saleState(course)}">${saleLabel(course)}</span><span>${facts.map(esc).join(' · ')}</span></p>
            <h3><a href="./course.html?course=${encodeURIComponent(course.id)}">${esc(title)}</a></h3>
            ${description ? `<p class="co-pick-text">${esc(description)}</p>` : ''}
            <p class="co-pick-foot"><span><strong>${salePrice(course)}</strong>${opens ? `<small>${esc(opens)}</small>` : ''}</span><button class="d-btn is-primary" type="button" data-add-item="${esc(course.id)}" aria-label="${tr('Agregar al carrito:', 'Add to cart:')} ${esc(title)}">${tr('Agregar', 'Add')}</button></p>
        </div>
    </li>`;
}

// Los cursos a la venta que la persona todavía no tiene. Si no queda ninguno, se dice por qué y a dónde ir.
export function emptyCart() {
    const list = courses.filter((course) => isForSale(course) && !hasAccess(course.id));
    if (!list.length) {
        const all = courses.some(isForSale);
        return `<div class="co-card co-nothing"><h2 class="co-card-title">${all ? tr('Ya tienes todos los cursos a la venta', 'You already have every course on sale') : tr('Hoy no hay cursos a la venta', 'There are no courses on sale today')}</h2>
            <p>${all ? tr('Sigue donde ibas, o mira qué cursos vienen.', 'Pick up where you left off, or see which courses are coming.') : tr('En el catálogo puedes ver cuáles vienen y pedir que te avisemos.', 'In the catalog you can see which ones are coming and ask us to notify you.')}</p>
            <p class="co-more">${all ? `<a class="d-btn is-primary" href="./campus.html#courses">${tr('Ir a mis cursos', 'Go to my courses')}</a>` : ''}<a class="d-btn ${all ? 'is-ghost' : 'is-primary'}" href="./catalog.html">${tr('Ver el catálogo', 'See the catalog')}</a></p></div>`;
    }
    return `<ul class="co-picks${list.length === 1 ? ' is-single' : ''}">${list.map(pick).join('')}</ul>
        <p class="co-more"><a class="d-btn is-ghost" href="./catalog.html">${tr('Ver el catálogo completo', 'See the full catalog')}</a><span>${tr('¿Tienes un código de beca de tu colegio? Se usa en la página de cada curso.', 'Do you have a scholarship code from your school? You use it on each course page.')}</span></p>`;
}

// ---------- Pagos apagados ----------

// ¿Ya se pidió el aviso, en este navegador, de todos los cursos del pedido?
export const alreadyAsked = (list) => list.length > 0 && list.every((course) => notifiedCourses().has(course.id));

// Se anota en la lista de interesados de cada curso que falte, la misma de «Avísame». Si uno falla, los anteriores quedan anotados y
// al intentarlo otra vez solo se piden los que faltan.
export async function askForNotice(list, { name, email }) {
    const pending = list.filter((course) => !notifiedCourses().has(course.id));
    for (const course of pending.length ? pending : list) {
        await api('POST', `/api/courses/${encodeURIComponent(course.id)}/notify`, { name, email, phone: '', website: '', consent: true, marketing: false, language: tr('es', 'en') });
        markNotified(course.id);
    }
}
