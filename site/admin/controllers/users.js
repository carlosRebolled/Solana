// Controlador de personas: búsqueda, alta, ficha, accesos a cursos, sesiones y contraseña.
import { refresh, sessionEnded } from '../core/events.js';
import { composeMail } from './mails.js';
import { session } from '../core/state.js';
import { plural } from '../core/format.js';
import { toast, busy, dialog, confirmAction, showLink, formData, submitForm, redraw, reloader, goTo } from '../core/ui.js';
import { Users } from '../models/people.js';
import { Courses } from '../models/catalog.js';
import { Certificates } from '../models/sales.js';
import { exportUrl } from '../models/site.js';
import { usersPage, userPage, newUserForm, USER_PARTS } from '../views/users.js';

export async function index({ el, query }) {
    const q = query.get('q') ?? '';
    const role = query.get('rol') ?? '';
    const data = await Users.search({ q, role, page: Number(query.get('page')) || 1 });
    el.innerHTML = usersPage({ data, q, role, exportUrl: await exportUrl('users') });

    el.querySelector('#user-search').addEventListener('submit', (event) => {
        event.preventDefault();
        const values = formData(event.target);
        location.hash = `#/personas?q=${encodeURIComponent(values.q)}&rol=${encodeURIComponent(values.rol)}`;
    });
    el.querySelector('#new-user').addEventListener('click', () => dialog(newUserForm(), {
        onSubmit: async (values) => {
            const created = await Users.create(values);
            refresh();
            showLink('Cuenta creada', 'Envía este enlace a la persona para que elija su contraseña. Vence en 72 horas y sirve una sola vez.', created.resetLink);
        }
    }));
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
    el.innerHTML = userPage({ data, courses, self });
    // Después de cada acción se redibujan las tarjetas, menos la que tenga algo escrito sin guardar.
    const reload = reloader(el, () => Users.find(id), (next) => {
        data = next;
        redraw(el, userPage({ data, courses, self }), USER_PARTS);
    });

    el.addEventListener('submit', async (event) => {
        const form = event.target;
        event.preventDefault();
        if (form.id === 'user-form') {
            let result;
            if (!(await submitForm(form, async (values) => { result = { ...await Users.update(id, values), email: values.email }; }))) return;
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
            if (!(await confirmAction('La persona dejará de ver las clases pagadas de este curso. No se devuelve dinero: para eso usa «Reembolsar» en Pedidos.', { label: 'Quitar acceso' }))) return;
            return busy(button, async () => { await Users.revoke(id, course); toast('Acceso quitado.'); reload(); });
        }
        if (button.matches('[data-cancel], [data-restore]')) {
            const { folio } = button.closest('[data-folio]').dataset;
            const revoke = button.matches('[data-cancel]');
            if (revoke && !(await confirmAction(`El certificado ${folio} aparecerá como «anulado» a quien lo verifique, también en LinkedIn. Puedes volver a validarlo después.`, { label: 'Anular' }))) return;
            return busy(button, async () => { await Certificates.setRevoked(folio, revoke); toast(revoke ? 'Certificado anulado.' : 'Certificado válido de nuevo.'); reload(); });
        }
        if (button.id === 'write-user') return composeMail(button, { title: `Escribir a ${user.name}`, to: user.email, name: user.name, fixed: true });
        if (button.id === 'reset-link') {
            return busy(button, async () => {
                const result = await Users.resetLink(id);
                showLink('Enlace para nueva contraseña', `Envíalo a ${user.email}. Vence en ${result.expiresInHours} horas y sirve una sola vez. Su contraseña actual sigue funcionando hasta que lo use.`, result.resetLink);
            });
        }
        if (button.id === 'revoke-sessions') {
            if (!(await confirmAction(self ? 'Se cerrarán todas tus sesiones, incluida esta.' : 'La persona tendrá que volver a iniciar sesión en todos sus dispositivos.', { label: 'Cerrar sesiones', danger: false }))) return;
            return busy(button, async () => { await Users.revokeSessions(id); toast('Sesiones cerradas.'); if (self) sessionEnded('Cerraste todas tus sesiones. Vuelve a entrar.'); else reload(); });
        }
        if (button.id === 'delete-user') {
            if (!(await confirmAction(`Se borrará la cuenta de ${user.email} con su progreso. Esto no se puede deshacer. Si tiene pedidos, desactívala en su lugar.`, { label: 'Borrar cuenta' }))) return;
            await busy(button, async () => { const { remaining } = await Users.remove(id); toast(`Cuenta borrada.${remainingText(remaining)}`); goTo('#/personas'); });
        }
    });
}
