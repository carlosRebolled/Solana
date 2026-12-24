// «Avísame»: ventana con un formulario corto para que alguien interesado en un curso Próximamente
// deje sus datos de contacto. No hace falta tener cuenta; con sesión, el nombre y el correo vienen
// llenos. Con servidor se guardan en la lista de interesados del panel (/api/courses/:id/notify).
// En la demostración se valida igual, pero no se guarda ni se envía nada.
import { backend, account, api } from './backend.js';
import { tr, esc, courseText, markNotified } from './ui.js';
import { findCourse } from './data.js';
import { phoneCodes, phoneOptions, phoneDigits, phoneProblem, joinPhone } from './account-fields.js';
import { formMessage, clearCorrected } from './field-error.js';

const DIALOG_ID = 'notify-dialog';

// `payments`: el curso ya está a la venta, pero los pagos siguen apagados.
const intro = (title, payments) => (payments
    ? [tr('Avísame cuando pueda matricularme', 'Tell me when I can enroll'), tr(`Te escribiremos cuando se abran los pagos y puedas comprar «${title}». No necesitas crear una cuenta y no se cobra nada.`, `We’ll contact you when payments open and you can buy “${title}”. You don’t need an account and nothing is charged.`)]
    : [tr('Avísame cuando esté disponible', 'Notify me when it’s available'), tr(`Te escribiremos cuando «${title}» se pueda comprar. No necesitas crear una cuenta.`, `We’ll contact you when “${title}” is available to buy. You don’t need an account.`)]);

function form(course, payments) {
    const user = backend ? account.user : null;
    const [title, lead] = intro(courseText(course).title, payments);
    // El teléfono empieza con el código del país de la cuenta; si no hay, con el de Estados Unidos.
    const country = phoneCodes.some(([iso]) => iso === user?.country) ? user.country : 'US';
    return `<div class="dialog-heading"><h2 id="notify-title">${title}</h2>
            <form method="dialog"><button class="d-btn is-ghost is-small" aria-label="${tr('Cerrar', 'Close')}">${tr('Cerrar', 'Close')}</button></form></div>
        <p class="muted">${esc(lead)}</p>
        <form class="notify-form" id="notify-form" novalidate>
            <label class="field"><span>${tr('Nombre', 'Name')}</span><input name="name" autocomplete="name" autocapitalize="words" maxlength="100" required value="${esc(user?.name ?? '')}"></label>
            <label class="field"><span>${tr('Correo electrónico', 'Email')}</span><input name="email" type="email" autocomplete="email" maxlength="254" required value="${esc(user?.email ?? '')}"></label>
            <div class="field"><label for="notify-phone">${tr('Teléfono o WhatsApp (opcional)', 'Phone or WhatsApp (optional)')}</label>
                <div class="notify-phone"><select name="phoneCode" aria-label="${tr('País del teléfono', 'Phone country')}">${phoneOptions(country, tr)}</select>
                <input id="notify-phone" name="phone" type="tel" autocomplete="tel-national" maxlength="25" inputmode="tel" placeholder="${tr(...phoneDigits(country))}"></div></div>
            <label class="notify-trap" aria-hidden="true">Sitio web <input name="website" tabindex="-1" autocomplete="off"></label>
            <label class="check-field"><input name="consent" type="checkbox" required> <span>${tr('Acepto que Solara me contacte sobre este curso.', 'I agree that Solara may contact me about this course.')}</span></label>
            <label class="check-field"><input name="marketing" type="checkbox"> <span>${tr('Al enviar este formulario acepto que Solara me contacte para fines promocionales, o publicitarios.', 'By submitting this form I agree that Solara may contact me for promotional or advertising purposes.')} ${tr('(opcional)', '(optional)')}</span></label>
            <p class="form-message" id="notify-message" role="status" aria-live="polite"></p>
            <button class="d-btn is-primary has-bell" type="submit">${tr('Avísame', 'Notify me')}</button>
        </form>`;
}

// Revisa lo mismo que el servidor, para avisar antes de enviar.
function problem(values) {
    if (values.name.trim().length < 2) return ['name', tr('Escribe tu nombre.', 'Enter your name.')];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email.trim())) return ['email', tr('Escribe un correo válido.', 'Enter a valid email.')];
    const phone = phoneProblem(values.phoneCode, values.phone);
    if (phone) return ['phone', tr(...phone)];
    if (!values.consent) return ['consent', tr('Marca la casilla para que podamos avisarte.', 'Tick the box so we can contact you.')];
    return null;
}

// Cualquier botón con data-notify="<curso>" abre esta ventana (tarjetas de cursos Próximamente).
document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-notify]');
    const course = button && findCourse(button.dataset.notify);
    if (!course) return;
    event.preventDefault();
    openNotify(course, document.documentElement.lang === 'en' ? 'en' : 'es');
});

export function openNotify(course, language = 'es', { payments = false } = {}) {
    document.getElementById(DIALOG_ID)?.remove();
    const dialog = Object.assign(document.createElement('dialog'), { id: DIALOG_ID, className: 'cart-dialog notify-dialog' });
    dialog.setAttribute('aria-labelledby', 'notify-title');
    dialog.lang = language;
    dialog.innerHTML = form(course, payments);
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    const element = dialog.querySelector('#notify-form');
    const field = (name) => element.elements[name];
    element.addEventListener('input', ({ target }) => clearCorrected(element, target));
    field('phoneCode').addEventListener('change', ({ target }) => { field('phone').placeholder = tr(...phoneDigits(target.value)); });
    element.addEventListener('submit', async (event) => {
        event.preventDefault();
        const values = { name: field('name').value, email: field('email').value, phone: field('phone').value, phoneCode: field('phoneCode').value, website: field('website').value, consent: field('consent').checked };
        const wrong = problem(values);
        if (wrong) { formMessage(element, wrong[1], true, field(wrong[0])); return; }
        const button = element.querySelector('button[type=submit]');
        button.disabled = true;
        try {
            if (backend) {
                const { phoneCode, ...person } = values;
                await api('POST', `/api/courses/${encodeURIComponent(course.id)}/notify`, { ...person, phone: joinPhone(phoneCode, person.phone), marketing: field('marketing').checked, language });
                markNotified(course.id);
            }
            element.innerHTML = `<p class="notify-done" tabindex="-1">${backend
                ? payments ? tr('¡Listo! Te escribiremos en cuanto puedas matricularte.', 'Done! We’ll contact you as soon as you can enroll.') : tr('¡Listo! Te avisaremos cuando el curso esté disponible.', 'Done! We’ll let you know when the course is available.')
                : tr('Es una demostración: tus datos no se guardaron ni se enviaron.', 'This is a demo: your details were not saved or sent.')}</p>`;
            // El botón enviado ya no existe: el foco pasa a la respuesta, así el lector de pantalla la lee.
            element.querySelector('.notify-done').focus();
        } catch (error) {
            button.disabled = false;
            const name = error.details?.field;
            formMessage(element, error.message, true, ['name', 'email', 'phone', 'consent'].includes(name) ? field(name) : null);
        }
    });
    dialog.showModal();
    dialog.querySelector('input[name=name]').focus();
}
