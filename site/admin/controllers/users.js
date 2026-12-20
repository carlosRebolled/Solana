// Controlador de personas: búsqueda, alta, ficha, accesos a cursos, sesiones y contraseña.
import { refresh } from '../core/events.js';
import { session } from '../core/state.js';
import { toast, busy, dialog, confirmAction, showLink, formData, onFormSubmit } from '../core/ui.js';
import { Users } from '../models/people.js';
import { Courses } from '../models/catalog.js';
import { Certificates } from '../models/sales.js';
import { exportUrl } from '../models/site.js';
import { usersPage, userPage, newUserForm } from '../views/users.js';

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
            // Se abre después de cerrar la ventana del formulario.
            setTimeout(() => showLink('Cuenta creada', 'Envía este enlace a la persona para que elija su contraseña. Vence en 72 horas y sirve una sola vez.', created.resetLink), 50);
            refresh();
        }
    }));
}

export async function show({ el, id }) {
    const [data, courses] = await Promise.all([Users.find(id), Courses.all()]);
    const { user } = data;
    const self = user.id === session.me.id;
    el.innerHTML = userPage({ data, courses, self });

    onFormSubmit(el.querySelector('#user-form'), async (values) => {
        await Users.update(id, values);
        toast('Cuenta guardada.');
        refresh();
    });
    el.querySelector('#grant-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const values = formData(event.target);
        if (!values.course) return toast('Ya tiene acceso a todos los cursos.', true);
        await busy(event.target.querySelector('button'), async () => { await Users.grant(id, values); toast('Acceso dado.'); refresh(); });
    });
    el.querySelector('#enrollment-list').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-revoke]');
        if (!button) return;
        const course = button.closest('[data-course]').dataset.course;
        if (await confirmAction('La persona dejará de ver las clases pagadas de este curso. No se devuelve dinero: para eso usa «Reembolsar» en Pedidos.', { label: 'Quitar acceso' })) {
            await busy(button, async () => { await Users.revoke(id, course); toast('Acceso quitado.'); refresh(); });
        }
    });
    el.querySelector('#certificate-list')?.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-cancel], [data-restore]');
        if (!button) return;
        const folio = button.closest('[data-folio]').dataset.folio;
        const revoke = button.matches('[data-cancel]');
        if (revoke && !(await confirmAction(`El certificado ${folio} aparecerá como «anulado» a quien lo verifique, también en LinkedIn. Puedes volver a validarlo después.`, { label: 'Anular' }))) return;
        await busy(button, async () => { await Certificates.setRevoked(folio, revoke); toast(revoke ? 'Certificado anulado.' : 'Certificado válido de nuevo.'); refresh(); });
    });
    el.querySelector('#credits-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const values = formData(event.target);
        await busy(event.target.querySelector('button'), async () => {
            await Users.adjustCredits(id, { amount: Number(values.amount), note: values.note });
            toast('Créditos ajustados.');
            refresh();
        });
    });
    el.querySelector('#reset-link').addEventListener('click', (event) => busy(event.currentTarget, async () => {
        const result = await Users.resetLink(id);
        showLink('Enlace para nueva contraseña', `Envíalo a ${user.email}. Vence en ${result.expiresInHours} horas y sirve una sola vez. Su contraseña actual sigue funcionando hasta que lo use.`, result.resetLink);
    }));
    el.querySelector('#revoke-sessions').addEventListener('click', async (event) => {
        const button = event.currentTarget;
        if (await confirmAction(self ? 'Se cerrarán todas tus sesiones, incluida esta.' : 'La persona tendrá que volver a iniciar sesión en todos sus dispositivos.', { label: 'Cerrar sesiones', danger: false })) {
            await busy(button, async () => { await Users.revokeSessions(id); toast('Sesiones cerradas.'); if (self) location.reload(); else refresh(); });
        }
    });
    el.querySelector('#delete-user')?.addEventListener('click', async (event) => {
        const button = event.currentTarget;
        if (await confirmAction(`Se borrará la cuenta de ${user.email} con su progreso. Esto no se puede deshacer. Si tiene pedidos, desactívala en su lugar.`, { label: 'Borrar cuenta' })) {
            await busy(button, async () => { await Users.remove(id); toast('Cuenta borrada.'); location.hash = '#/personas'; });
        }
    });
}
