// Controlador de personas: búsqueda, alta, ficha, accesos a cursos, sesiones y contraseña.
import { refresh, sessionEnded } from '../core/events.js';
import { composeMail } from './mails.js';
import { session, can } from '../core/state.js';
import { plural } from '../core/format.js';
import { readFilters } from '../core/filters.js';
import { environment } from '../../js/environment.js';
import { toast, busy, dialog, openWith, confirmAction, showLink, editedData, submitForm, redraw, reloader, goTo, startList, listHref, bindFilters, bindRowMenus } from '../core/ui.js';
import { Users } from '../models/people.js';
import { Courses } from '../models/catalog.js';
import { Certificates, Orders } from '../models/sales.js';
import { Chats } from '../models/chat.js';
import { orderDetail } from '../views/sales.js';
import { mailDetail } from '../views/mails.js';
import { exportUrl } from '../models/site.js';
import { usersPage, userPage, userQuery, newUserForm, invitation, accountCreated, accountExists, USER_FILTERS, USER_PARTS } from '../views/users.js';

export async function index({ el, query }) {
    startList(el, 'Personas');
    // Con «?nuevo=1», `rol` es el de la cuenta que se va a crear, no un filtro.
    const creating = query.has('nuevo');
    const filters = readFilters(creating ? new URLSearchParams() : query, USER_FILTERS);
    const asked = userQuery(filters);
    const [data, courses, csv, access] = await Promise.all([Users.search({ ...asked, page: Number(query.get('page')) || 1 }), Courses.all(), exportUrl('users', asked), exportUrl('enrollments', asked)]);
    el.innerHTML = usersPage({ data, filters, courses, exportUrl: csv, accessUrl: access });

    let preset = creating && ['editor', 'admin'].includes(query.get('rol')) ? query.get('rol') : 'student';
    el.querySelector('#new-user').addEventListener('click', () => { createAccount(preset); preset = 'student'; });
    el.querySelector('[data-new-team]').addEventListener('click', () => createAccount('editor'));
    bindRowMenus(el);
    bindFilters(el, 'personas');
}

// Crea la cuenta y deja listo el mensaje para mandarle su enlace.
function createAccount(role) {
    const box = dialog(newUserForm(role), {
        onSubmit: async (values, form) => {
            const created = await Users.create(values).catch((error) => {
                if (error.details?.user) form.querySelector('.adm-error').insertAdjacentHTML('afterend', `<p class="adm-note" data-exists>${accountExists(error.details)}</p>`);
                throw error;
            });
            refresh();
            const name = `${values.firstName} ${values.lastName}`.trim();
            const message = invitation({ ...values, resetLink: created.resetLink, panel: new URL(environment.backend ? '/admin' : './admin.html', location.href).href });
            const done = dialog(accountCreated({ name, body: message.body, canMail: can('mail') }));
            done.querySelector('[data-copy-invite]').addEventListener('click', async () => {
                try { await navigator.clipboard.writeText(message.body); toast('Mensaje copiado.'); } catch { toast('No se pudo copiar. Selecciona el texto y cópialo.', true); }
            });
            done.querySelector('[data-mail-invite]')?.addEventListener('click', (event) => composeMail(event.currentTarget, { title: `Escribir a ${name}`, to: values.email, name, ...message, fixed: true }));
        }
    });
    const form = box.querySelector('form');
    form.addEventListener('submit', () => form.querySelector('[data-exists]')?.remove(), true);
    form.elements.role.addEventListener('change', () => { form.querySelector('h2').textContent = form.elements.role.value === 'editor' ? 'Nuevo colaborador' : 'Nueva cuenta'; });
}

// Al borrar una cuenta quedan guardados los mensajes y avisos que mandó con ese correo: se dice dónde están.
function remainingText(remaining = {}) {
    const items = [
        remaining.feedback ? `${plural(remaining.feedback, 'mensaje', 'mensajes')} en «Mensajes»` : '',
        remaining.leads ? `${plural(remaining.leads, 'pedido de aviso', 'pedidos de aviso')} en «Interesados»` : '',
        remaining.mails ? `${plural(remaining.mails, 'correo enviado', 'correos enviados')} en «Correos»` : ''
    ].filter(Boolean);
    return items.length ? ` Con ese correo todavía hay ${items.join(' y ')}. Si la persona pidió borrar todos sus datos, bórralos también ahí.` : '';
}

// Por qué, al guardar una cuenta, hay que entregar un enlace para elegir contraseña (needsResetLink en el servidor).
const LINK_REASONS = {
    team: 'El correo de esta cuenta todavía no está confirmado. Por seguridad, al darle un rol del equipo se cerraron sus sesiones y su contraseña anterior ya no sirve.',
    email: 'Esta persona no tiene contraseña. Con el cambio de correo dejaron de servir los enlaces anteriores y la entrada con Google, Microsoft o Apple, si la usaba.'
};

export async function show({ el, id }) {
    const [first, courses] = await Promise.all([Users.find(id), Courses.all()]);
    let data = first;
    const self = data.user.id === session.me.id;
    const options = { courses, self, back: listHref('personas'), canChat: can('chat'), canNotify: can('notify'), demo: !environment.backend };
    el.innerHTML = userPage({ data, ...options });
    bindRowMenus(el);
    // Después de cada acción se redibujan las tarjetas, menos la que tenga algo escrito sin guardar.
    const reload = reloader(el, () => Users.find(id), (next) => {
        data = next;
        redraw(el, userPage({ data, ...options }), USER_PARTS);
    });

    el.addEventListener('submit', async (event) => {
        const form = event.target;
        event.preventDefault();
        if (form.id === 'user-form') {
            let result;
            if (!(await submitForm(form, async (values) => { result = { email: values.email, ...await Users.update(id, editedData(form)) }; }))) return;
            toast('Cuenta guardada.');
            reload();
            if (result.resetLink && self) showLink('Elige tu contraseña', `Tu cuenta no tiene contraseña y, con el cambio de correo, dejó de servir tu entrada con Google, Microsoft o Apple. Guarda este enlace y ábrelo para elegirla antes de cerrar la sesión. Vence en ${result.expiresInHours} horas y sirve una sola vez.`, result.resetLink);
            else if (result.resetLink) showLink('Enlace para elegir contraseña', `${LINK_REASONS[result.reason] ?? ''} Envía este enlace a ${result.email}. Vence en ${result.expiresInHours} horas y sirve una sola vez.`.trim(), result.resetLink);
        }
        if (form.id === 'grant-form') {
            if (!form.elements.course.value) return toast('Ya tiene acceso a todos los cursos.', true);
            if (await submitForm(form, (values) => Users.grant(id, values))) { toast('Acceso dado.'); reload(); }
        }
        if (form.id === 'credits-form' && await submitForm(form, (values) => Users.adjustCredits(id, { amount: Number(values.amount), note: values.note }))) {
            toast('Créditos ajustados.');
            reload();
        }
    });
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        const { user } = data;
        if (button.matches('[data-revoke]')) {
            const course = button.closest('[data-course]').dataset.course;
            if (!(await confirmAction('La persona dejará de ver las clases pagadas de este curso. No se devuelve dinero: para eso usa «Reembolsar» en Pedidos.', { label: 'Quitar acceso', title: '¿Quitar el acceso?' }))) return;
            return busy(button, async () => { await Users.revoke(id, course); toast('Acceso quitado.'); reload(); });
        }
        if (button.matches('[data-cancel], [data-restore]')) {
            const { folio } = button.closest('[data-folio]').dataset;
            const revoke = button.matches('[data-cancel]');
            if (revoke && !(await confirmAction(`El certificado ${folio} aparecerá como «anulado» a quien lo verifique, también en LinkedIn. Puedes volver a validarlo después.`, { label: 'Anular', title: '¿Anular el certificado?' }))) return;
            return busy(button, async () => { await Certificates.setRevoked(folio, revoke); toast(revoke ? 'Certificado anulado.' : 'Certificado válido de nuevo.'); reload(); });
        }
        if (button.id === 'open-chat') return busy(button, async () => { location.hash = `#/chat/${encodeURIComponent((await Chats.open(id)).id)}`; });
        if (button.matches('[data-order-detail]')) return openWith(button, () => Orders.find(button.dataset.orderDetail), (detail) => dialog(orderDetail(detail)));
        if (button.matches('[data-view-mail]')) {
            const mail = data.mails.find((item) => item.id === button.closest('[data-mail]').dataset.mail);
            const box = dialog(mailDetail(mail));
            return box.querySelector('[data-again]').addEventListener('click', (again) => composeMail(again.currentTarget, { title: `Escribir a ${user.name}`, to: user.email, name: user.name, subject: mail.subject, body: mail.body, fixed: true }, reload));
        }
        if (button.id === 'toggle-access') {
            const suspend = user.status === 'active';
            if (suspend && !(await confirmAction(`${user.name} no podrá entrar ${user.role === 'student' ? 'al campus' : 'al panel ni al campus'} y se cerrarán sus sesiones. ${user.role === 'student' ? 'Sus cursos y su avance se conservan.' : 'Sus artículos y sus cambios se conservan.'} Puedes devolverle el acceso cuando quieras.`, { label: 'Suspender acceso', title: '¿Suspender el acceso?' }))) return;
            return busy(button, async () => { await Users.update(id, { status: suspend ? 'disabled' : 'active' }); toast(suspend ? 'Acceso suspendido.' : 'Acceso devuelto.'); reload(); });
        }
        if (button.id === 'write-user') return composeMail(button, { title: `Escribir a ${user.name}`, to: user.email, name: user.name, fixed: true }, reload);
        if (button.id === 'reset-link') {
            return busy(button, async () => {
                const result = await Users.resetLink(id);
                showLink('Enlace para nueva contraseña', `Envíalo a ${user.email}. Vence en ${result.expiresInHours} horas y sirve una sola vez. Su contraseña actual sigue funcionando hasta que lo use.`, result.resetLink);
            });
        }
        if (button.id === 'revoke-sessions') {
            if (!(await confirmAction(self ? 'Se cerrarán todas tus sesiones, incluida esta.' : 'La persona tendrá que volver a iniciar sesión en todos sus dispositivos.', { label: 'Cerrar sesiones', danger: false, title: '¿Cerrar las sesiones?' }))) return;
            return busy(button, async () => { await Users.revokeSessions(id); toast('Sesiones cerradas.'); if (self) sessionEnded('Cerraste todas tus sesiones. Vuelve a entrar.'); else reload(); });
        }
        if (button.id === 'delete-user') {
            if (!(await confirmAction(`Se borrará la cuenta de ${user.email} con su progreso. Esto no se puede deshacer. Si tiene pedidos, desactívala en su lugar.`, { label: 'Borrar cuenta', title: '¿Borrar la cuenta?' }))) return;
            await busy(button, async () => { const { remaining } = await Users.remove(id); toast(`Cuenta borrada.${remainingText(remaining)}`); goTo('#/personas'); });
        }
    });
}
