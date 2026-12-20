// «Avísame»: ventana con un formulario corto para que alguien interesado en un curso Próximamente
// deje sus datos de contacto. No hace falta tener cuenta; con sesión, el nombre y el correo vienen
// llenos. Con servidor se guardan en la lista de interesados del panel (/api/courses/:id/notify).
// En la demostración se valida igual, pero no se guarda ni se envía nada.
import { backend, account, api } from './backend.js';
import { tr, esc, courseText, markNotified } from './ui.js';
import { findCourse } from './data.js';

const DIALOG_ID = 'notify-dialog';

function form(course) {
    const user = backend ? account.user : null;
    const { title } = courseText(course);
    return `<div class="dialog-heading"><h2 id="notify-title">${tr('Avísame cuando esté disponible', 'Notify me when it’s available')}</h2>
            <form method="dialog"><button class="button outline" aria-label="${tr('Cerrar', 'Close')}">${tr('Cerrar', 'Close')}</button></form></div>
        <p class="muted">${esc(tr(`Te escribiremos cuando «${title}» se pueda comprar. No necesitas crear una cuenta.`, `We’ll contact you when “${title}” is available to buy. You don’t need an account.`))}</p>
        <form class="notify-form" id="notify-form" novalidate>
            <label class="field"><span>${tr('Nombre', 'Name')}</span><input name="name" autocomplete="name" maxlength="100" required value="${esc(user?.name ?? '')}"></label>
            <label class="field"><span>${tr('Correo electrónico', 'Email')}</span><input name="email" type="email" autocomplete="email" maxlength="254" required value="${esc(user?.email ?? '')}"></label>
            <label class="field"><span>${tr('Teléfono o WhatsApp (opcional)', 'Phone or WhatsApp (optional)')}</span><input name="phone" type="tel" autocomplete="tel" maxlength="40" inputmode="tel"></label>
            <label class="notify-trap" aria-hidden="true">Sitio web <input name="website" tabindex="-1" autocomplete="off"></label>
            <label class="check-field"><input name="consent" type="checkbox" required> <span>${tr('Acepto que Solara me contacte sobre este curso.', 'I agree that Solara may contact me about this course.')}</span></label>
            <button class="btn btn-primary" type="submit">${tr('Avísame', 'Notify me')}</button>
            <p class="form-message" id="notify-message" role="status" aria-live="polite"></p>
        </form>`;
}

// Revisa lo mismo que el servidor, para avisar antes de enviar.
function problem(values) {
    if (values.name.trim().length < 2) return ['name', tr('Escribe tu nombre.', 'Enter your name.')];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email.trim())) return ['email', tr('Escribe un correo válido.', 'Enter a valid email.')];
    if (values.phone.trim() && !/^\+?[0-9 ()-]{7,40}$/.test(values.phone.trim())) return ['phone', tr('El teléfono solo puede tener números, espacios, guiones, paréntesis y «+».', 'The phone number can only have digits, spaces, dashes, parentheses and “+”.')];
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

export function openNotify(course, language = 'es') {
    document.getElementById(DIALOG_ID)?.remove();
    const dialog = Object.assign(document.createElement('dialog'), { id: DIALOG_ID, className: 'cart-dialog notify-dialog' });
    dialog.setAttribute('aria-labelledby', 'notify-title');
    dialog.lang = language;
    dialog.innerHTML = form(course);
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    const element = dialog.querySelector('#notify-form');
    const message = dialog.querySelector('#notify-message');
    element.addEventListener('submit', async (event) => {
        event.preventDefault();
        const field = (name) => element.elements[name];
        const values = { name: field('name').value, email: field('email').value, phone: field('phone').value, website: field('website').value, consent: field('consent').checked, language };
        for (const name of ['name', 'email', 'phone', 'consent']) field(name).removeAttribute('aria-invalid');
        const wrong = problem(values);
        if (wrong) {
            field(wrong[0]).setAttribute('aria-invalid', 'true');
            field(wrong[0]).focus();
            message.textContent = wrong[1];
            return;
        }
        const button = element.querySelector('button[type=submit]');
        button.disabled = true;
        try {
            if (backend) {
                await api('POST', `/api/courses/${encodeURIComponent(course.id)}/notify`, values);
                markNotified(course.id);
            }
            element.innerHTML = `<p class="notify-done">${backend
                ? tr('¡Listo! Te avisaremos cuando el curso esté disponible.', 'Done! We’ll let you know when the course is available.')
                : tr('Es una demostración: tus datos no se guardaron ni se enviaron.', 'This is a demo: your details were not saved or sent.')}</p>`;
        } catch (error) {
            // Los errores de datos (400), curso ya a la venta (409) o demasiados envíos (429) se explican tal cual.
            message.textContent = [400, 409, 429].includes(error.status) ? error.message : tr('No pudimos guardar tus datos. Inténtalo de nuevo en unos minutos.', 'We couldn’t save your details. Please try again in a few minutes.');
            button.disabled = false;
        }
    });
    dialog.showModal();
    dialog.querySelector('input[name=name]').focus();
}
