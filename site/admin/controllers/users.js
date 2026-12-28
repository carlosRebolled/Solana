// Controlador de personas: búsqueda, alta, ficha, accesos a cursos, sesiones y contraseña.
import { refresh, sessionEnded } from '../core/events.js';
import { composeMail } from './mails.js';
import { session, can } from '../core/state.js';
import { plural } from '../core/format.js';
import { readFilters } from '../core/filters.js';
import { tr, lang } from '../core/language.js';
import { environment } from '../../js/environment.js';
import { toast, busy, dialog, openWith, confirmAction, showLink, editedData, submitForm, redraw, reloader, goTo, startList, listHref, bindFilters, bindRowMenus } from '../core/ui.js';
import { Users } from '../models/people.js';
import { Courses } from '../models/catalog.js';
import { Certificates, Orders } from '../models/sales.js';
import { Chats } from '../models/chat.js';
import { orderDetail, removeAccessForm, removeAccessQuestion, toReturn, REFUND_CHOICES } from '../views/sales.js';
import { mailDetail } from '../views/mails.js';
import { exportUrl } from '../models/site.js';
import { usersPage, userPage, userQuery, newUserForm, invitation, accountCreated, accountExists, USER_FILTERS, USER_PARTS } from '../views/users.js';
import { forgetPasswords } from '../core/password-field.js';
import { accountData, bindAccessChoice, bindPersonPasswords, showPassword, showSavedPassword } from './passwords.js';

export async function index({ el, query }) {
    startList(el, tr('Personas', 'People'));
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

// Crea la cuenta con su contraseña o, si se eligió un enlace, deja listo el mensaje para mandárselo. La cuenta queda en el idioma del panel, el mismo del mensaje:
// después la persona elige el suyo en el sitio.
function createAccount(role) {
    const box = dialog(newUserForm(role, { demo: !environment.backend }), {
        onClose: () => forgetPasswords(form),
        onSubmit: async (all, form) => {
            const values = accountData(all);
            const created = await Users.create({ ...values, language: lang() }).catch((error) => {
                if (error.details?.user) form.querySelector('.adm-error').insertAdjacentHTML('afterend', `<p class="adm-note" data-exists>${accountExists(error.details)}</p>`);
                throw error;
            });
            refresh();
            const name = `${values.firstName} ${values.lastName}`.trim();
            if (values.password) return showPassword({ ...values, name, created: true });
            const message = invitation({ ...values, resetLink: created.resetLink, panel: new URL(environment.backend ? '/admin' : './admin.html', location.href).href });
            const done = dialog(accountCreated({ name, body: message.body, canMail: can('mail') }));
            done.querySelector('[data-copy-invite]').addEventListener('click', async () => {
                try { await navigator.clipboard.writeText(message.body); toast(tr('Mensaje copiado.', 'Message copied.')); } catch { toast(tr('No se pudo copiar. Selecciona el texto y cópialo.', 'It could not be copied. Select the text and copy it.'), true); }
            });
            done.querySelector('[data-mail-invite]')?.addEventListener('click', (event) => composeMail(event.currentTarget, { title: tr(`Escribir a ${name}`, `Write to ${name}`), to: values.email, name, ...message, language: lang(), fixed: true }));
        }
    });
    const form = box.querySelector('form');
    bindAccessChoice(form);
    form.addEventListener('submit', () => form.querySelector('[data-exists]')?.remove(), true);
    form.elements.role.addEventListener('change', () => { form.querySelector('h2').textContent = form.elements.role.value === 'editor' ? tr('Nuevo colaborador', 'New collaborator') : tr('Nueva cuenta', 'New account'); });
}

// Al borrar una cuenta quedan guardados los mensajes y avisos que mandó con ese correo: se dice dónde están.
function remainingText(remaining = {}) {
    const items = [
        remaining.feedback ? tr(`${plural(remaining.feedback, 'mensaje', 'mensajes')} en «Mensajes»`, `${plural(remaining.feedback, 'message', 'messages')} in “Messages”`) : '',
        remaining.leads ? tr(`${plural(remaining.leads, 'pedido de aviso', 'pedidos de aviso')} en «Interesados»`, `${plural(remaining.leads, 'request', 'requests')} in “Waitlist”`) : '',
        remaining.newsletter ? tr(`${plural(remaining.newsletter, 'registro', 'registros')} en «Interesados → Boletín» o «Programas pedidos»`, `${plural(remaining.newsletter, 'entry', 'entries')} in “Waitlist → Newsletter” or “Syllabus requests”`) : '',
        remaining.mails ? tr(`${plural(remaining.mails, 'correo enviado', 'correos enviados')} en «Correos»`, `${plural(remaining.mails, 'sent email', 'sent emails')} in “Emails”`) : ''
    ].filter(Boolean);
    if (!items.length) return '';
    return tr(` Con ese correo todavía hay ${items.join(' y ')}. Si la persona pidió borrar todos sus datos, bórralos también ahí.`, ` That email address still has ${new Intl.ListFormat('en-US').format(items)}. If the person asked for all their data to be deleted, delete it there too.`);
}

// Por qué, al guardar una cuenta, hay que entregar un enlace para elegir contraseña (needsResetLink en el servidor).
const LINK_REASONS = {
    team: tr('El correo de esta cuenta todavía no está confirmado. Por seguridad, al darle un rol del equipo se cerraron sus sesiones y su contraseña anterior ya no sirve.', 'The email address of this account is not confirmed yet. For security, giving it a team role signed it out everywhere and its old password no longer works.'),
    email: tr('Esta persona no tiene contraseña. Con el cambio de correo dejaron de servir los enlaces anteriores y la entrada con Google, Microsoft o Apple, si la usaba.', 'This person has no password. After the email address change, any earlier links stopped working, and so did signing in with Google, Microsoft or Apple if they used it.')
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
    bindPersonPasswords(el, () => ({ ...data.user, identities: data.identities }), reload);

    el.addEventListener('submit', async (event) => {
        const form = event.target;
        event.preventDefault();
        if (form.id === 'user-form') {
            let result;
            if (!(await submitForm(form, async (values) => { result = { email: values.email, values, ...await Users.update(id, editedData(form)) }; }))) return;
            toast(tr('Cuenta guardada.', 'Account saved.'));
            if (result.values.password) showSavedPassword(data.user, result.values);
            reload();
            if (result.resetLink && self) showLink(tr('Elige tu contraseña', 'Choose your password'), tr(`Tu cuenta no tiene contraseña y, con el cambio de correo, dejó de servir tu entrada con Google, Microsoft o Apple. Guarda este enlace y ábrelo para elegirla antes de cerrar la sesión. Vence en ${result.expiresInHours} horas y sirve una sola vez.`, `Your account has no password and, after the email address change, you can no longer sign in with Google, Microsoft or Apple. Save this link and open it to choose a password before you sign out. It expires in ${result.expiresInHours} hours and works only once.`), result.resetLink);
            else if (result.resetLink) showLink(tr('Enlace para elegir contraseña', 'Link to choose a password'), `${LINK_REASONS[result.reason] ?? ''} ${tr(`Envía este enlace a ${result.email}. Vence en ${result.expiresInHours} horas y sirve una sola vez.`, `Send this link to ${result.email}. It expires in ${result.expiresInHours} hours and works only once.`)}`.trim(), result.resetLink);
        }
        if (form.id === 'grant-form') {
            if (!form.elements.course.value) return toast(tr('Ya tiene acceso a todos los cursos.', 'They already have access to every course.'), true);
            if (await submitForm(form, (values) => Users.grant(id, values))) { toast(tr('Acceso dado.', 'Access given.')); reload(); }
        }
        if (form.id === 'note-form' && await submitForm(form, (values) => Users.addNote(id, values.note))) { toast(tr('Nota guardada.', 'Note saved.')); reload(); }
        if (form.id === 'credits-form' && await submitForm(form, (values) => Users.adjustCredits(id, { amount: Number(values.amount), note: values.note }))) {
            toast(tr('Créditos ajustados.', 'Credits adjusted.'));
            reload();
        }
    });
    // Quitar un curso: se elige qué pasa con el dinero y se confirma aparte, para que un toque sin querer no quite ni devuelva nada.
    function removeCourse(button, courseId) {
        const row = data.enrollments.find((item) => item.course_id === courseId);
        const order = can('sales') && data.orders.find((item) => item.id === row.order_id && item.status === 'paid');
        return openWith(button, async () => ({ paid: order ? await Orders.find(order.id) : null }), async ({ paid }) => {
            const detail = paid && toReturn(paid.order) > 0 ? paid : null;
            const about = { course: { ...row, id: courseId }, person: data.user, detail };
            const remove = async () => { await Users.revoke(id, courseId); toast(tr('Acceso quitado.', 'Access removed.')); reload(); };
            // Sin un pago por devolver (beca, regalo o pedido en cero) basta con confirmar.
            if (!detail) {
                const question = removeAccessQuestion('only', about);
                return await confirmAction(question.text, question) && busy(button, remove);
            }
            const box = dialog(removeAccessForm(about), {
                guard: false,
                onSubmit: async ({ choice, note = '' }) => {
                    if (!choice) throw new Error(tr('Elige una opción para continuar.', 'Choose an option to continue.'));
                    const question = removeAccessQuestion(choice, about);
                    if (!(await confirmAction(question.text, question))) throw Object.assign(new Error(tr('No se hizo ningún cambio.', 'No changes were made.')), { code: 'cancelled' });
                    if (choice === 'only') return remove();
                    await Orders.refund(order.id, { recordOnly: choice === 'record', revoke: true, note });
                    toast(tr('Curso quitado y reembolso registrado.', 'Course removed and refund recorded.'));
                    reload();
                }
            });
            box.querySelector('form').addEventListener('change', ({ target }) => {
                const extra = box.querySelector('[data-refund-only]');
                if (target.name === 'choice') extra.hidden = !REFUND_CHOICES.includes(target.value);
            });
        });
    }
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        const { user } = data;
        if (button.matches('[data-delete-note]')) {
            if (!(await confirmAction(tr('La nota deja de estar para todo el equipo.', 'The note will be gone for the whole team.'), { label: tr('Borrar la nota', 'Delete note') }))) return;
            return busy(button, async () => { await Users.removeNote(id, button.closest('[data-note]').dataset.note); toast(tr('Nota borrada.', 'Note deleted.')); reload(); });
        }
        if (button.matches('[data-revoke]')) {
            const course = button.closest('[data-course]').dataset.course;
            return removeCourse(button, course);
        }
        if (button.matches('[data-cancel], [data-restore]')) {
            const { folio } = button.closest('[data-folio]').dataset;
            const revoke = button.matches('[data-cancel]');
            if (revoke && !(await confirmAction(tr(`El certificado ${folio} aparecerá como «anulado» a quien lo verifique, también en LinkedIn. Puedes volver a validarlo después.`, `Certificate ${folio} will show as “revoked” to anyone who verifies it, on LinkedIn too. You can validate it again later.`), { label: tr('Anular', 'Revoke'), title: tr('¿Anular el certificado?', 'Revoke the certificate?') }))) return;
            return busy(button, async () => { await Certificates.setRevoked(folio, revoke); toast(revoke ? tr('Certificado anulado.', 'Certificate revoked.') : tr('Certificado válido de nuevo.', 'The certificate is valid again.')); reload(); });
        }
        if (button.id === 'open-chat') return busy(button, async () => { location.hash = `#/chat/${encodeURIComponent((await Chats.open(id)).id)}`; });
        if (button.matches('[data-order-detail]')) return openWith(button, () => Orders.find(button.dataset.orderDetail), (detail) => dialog(orderDetail(detail)));
        if (button.matches('[data-view-mail]')) {
            const mail = data.mails.find((item) => item.id === button.closest('[data-mail]').dataset.mail);
            const box = dialog(mailDetail(mail));
            return box.querySelector('[data-again]').addEventListener('click', (again) => composeMail(again.currentTarget, { title: tr(`Escribir a ${user.name}`, `Write to ${user.name}`), to: user.email, name: user.name, subject: mail.subject, body: mail.body, fixed: true }, reload));
        }
        if (button.id === 'toggle-access') {
            const suspend = user.status === 'active';
            if (suspend && !(await confirmAction(tr(`${user.name} no podrá entrar ${user.role === 'student' ? 'al campus' : 'al panel ni al campus'} y se cerrarán sus sesiones. ${user.role === 'student' ? 'Sus cursos y su avance se conservan.' : 'Sus artículos y sus cambios se conservan.'} Puedes devolverle el acceso cuando quieras.`,
                `${user.name} won’t be able to sign in to ${user.role === 'student' ? 'the campus' : 'the panel or the campus'} and will be signed out everywhere. ${user.role === 'student' ? 'Their courses and progress are kept.' : 'Their posts and changes are kept.'} You can restore their access at any time.`), { label: tr('Suspender acceso', 'Suspend access'), title: tr('¿Suspender el acceso?', 'Suspend access?') }))) return;
            return busy(button, async () => { await Users.update(id, { status: suspend ? 'disabled' : 'active' }); toast(suspend ? tr('Acceso suspendido.', 'Access suspended.') : tr('Acceso devuelto.', 'Access restored.')); reload(); });
        }
        if (button.id === 'write-user') return composeMail(button, { title: tr(`Escribir a ${user.name}`, `Write to ${user.name}`), to: user.email, name: user.name, fixed: true }, reload);
        if (button.matches('#reset-link, [data-reset-link]')) {
            return busy(button, async () => {
                const result = await Users.resetLink(id);
                showLink(tr('Enlace para nueva contraseña', 'Link for a new password'), tr(`Envíalo a ${user.email}. Vence en ${result.expiresInHours} horas y sirve una sola vez. Su contraseña actual sigue funcionando hasta que lo use.`, `Send it to ${user.email}. It expires in ${result.expiresInHours} hours and works only once. Their current password keeps working until they use it.`), result.resetLink);
            });
        }
        if (button.id === 'revoke-sessions') {
            if (!(await confirmAction(self ? tr('Se cerrarán todas tus sesiones, incluida esta.', 'You will be signed out everywhere, including here.') : tr('La persona tendrá que volver a iniciar sesión en todos sus dispositivos.', 'They will have to sign in again on all their devices.'), { label: tr('Cerrar sesiones', 'Sign out everywhere'), danger: false, title: tr('¿Cerrar las sesiones?', 'Sign out everywhere?') }))) return;
            return busy(button, async () => { await Users.revokeSessions(id); toast(tr('Sesiones cerradas.', 'Signed out everywhere.')); if (self) sessionEnded(tr('Cerraste todas tus sesiones. Vuelve a entrar.', 'You signed out everywhere. Sign in again.')); else reload(); });
        }
        if (button.id === 'delete-user') {
            if (!(await confirmAction(tr(`Se borrará la cuenta de ${user.email} con su progreso. Esto no se puede deshacer. Si tiene pedidos, desactívala en su lugar.`, `The account of ${user.email} and its progress will be deleted. This can’t be undone. If it has orders, deactivate it instead.`), { label: tr('Borrar cuenta', 'Delete account'), title: tr('¿Borrar la cuenta?', 'Delete the account?') }))) return;
            await busy(button, async () => { const { remaining } = await Users.remove(id); toast(`${tr('Cuenta borrada.', 'Account deleted.')}${remainingText(remaining)}`); goTo('#/personas'); });
        }
    });
}
