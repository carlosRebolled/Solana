// Controlador de «Mensajes»: leer, responder (en el chat o por correo), pasar a la administración y resolver.
import { refresh } from '../core/events.js';
import { readFilters } from '../core/filters.js';
import { toast, busy, fail, confirmAction, submitForm, redraw, trackForms, dialog, bindFilters } from '../core/ui.js';
import { can } from '../core/state.js';
import { tr } from '../core/language.js';
import { Feedback, exportUrl } from '../models/site.js';
import { Chats } from '../models/chat.js';
import { Handoffs } from '../models/team.js';
import { composeMail } from './mails.js';
import { handBack, mountDesk, passOn } from './team.js';
import { index as reviewsIndex } from './reviews.js';
import { messagesPage, messageQuery, belongs, chatReplyForm, replySubject } from '../views/messages.js';

const FILTERS = ['estado', 'q', 'tipo', 'respuesta', 'mensaje'];

// `updateBadge` actualiza el contador del menú y devuelve cuántos hay de cada uno.
export async function index({ el, query, updateBadge }) {
    if (query.get('ver') === 'opiniones') return reviewsIndex({ el, query });
    const filters = readFilters(query, FILTERS);
    const data = await Feedback.list({ ...messageQuery(filters), page: Number(query.get('page')) || 1 });
    const options = { data, filters, exportUrl: await exportUrl('feedback', messageQuery(filters)), canMail: can('mail'), canChat: can('chat'), canUsers: can('users'), open: new Set([query.get('abrir') || filters.mensaje]) };
    const aside = { aside: !options.canMail };
    el.innerHTML = messagesPage(options);
    updateBadge(data.counts);

    const list = el.querySelector('#feedback-list');
    const itemOf = (row) => data.feedback.find(({ id }) => String(id) === row.dataset.id);
    // Lo que el equipo tiene anotado se dibuja al abrir cada mensaje.
    const targetOf = (item) => ({ type: 'feedback', id: item.id, name: item.name || tr('Esta persona', 'This person') });
    function drawDesk(row) {
        const slot = row?.querySelector('[data-desk-slot]');
        const item = row && itemOf(row);
        if (!slot || slot.childElementCount || !item?.desk) return;
        mountDesk(slot, targetOf(item), item.desk, { onChange: (desk) => { item.desk = desk; } });
    }
    list.addEventListener('toggle', (event) => {
        if (!event.target.matches('.adm-msg')) return;
        options.open[event.target.open ? 'add' : 'delete'](event.target.dataset.id);
        if (event.target.open) drawDesk(event.target);
    }, true);
    for (const row of list.querySelectorAll('.adm-msg[open]')) drawDesk(row);

    // Lo que se escribió en la nota. Si no se tocó, no se manda: con esta página abierta, otra persona pudo dejar otra.
    const noteOf = (row) => { const field = row.querySelector('[name="admin_note"]'); return field.value === field.defaultValue ? undefined : field.value.trim(); };
    // Se manda solo lo que cambió en esta página: con ella abierta, otra persona pudo escribir la nota o resolver el mensaje.
    async function update(item, { status = item.status, admin_note = item.admin_note ?? '' }) {
        const data = { ...(status === item.status ? {} : { status }), ...(admin_note === (item.admin_note ?? '') ? {} : { admin_note }) };
        if (!Object.keys(data).length) return;
        const before = { status: item.status, admin_note: item.admin_note };
        // Si la nota cambió mientras tanto, el error la muestra; al guardar otra vez, ya se sabe qué se reemplaza.
        const { item: saved } = await Feedback.update(item.id, { ...data, before }).catch((error) => { Object.assign(item, error.details?.current); throw error; });
        Object.assign(item, saved);
    }
    // Una nota escrita sin guardar se guarda con el cambio que se hizo en ese mensaje: así no se pierde al dibujarlo otra vez.
    async function saveNote(row, item) {
        await update(item, { admin_note: noteOf(row) });
        trackForms(row); // ya no queda nada sin guardar aquí
    }

    // Después de un cambio: el mensaje se dibuja otra vez, o sale de la lista si ya no es de este filtro. Los demás no se
    // tocan: en ellos puede haber una nota a medio escribir.
    async function changed(row, item) {
        // Si la nota no se pudo guardar (otra persona escribió otra), se dice por qué y el mensaje no se dibuja otra vez: se perdería.
        if (!(await saveNote(row, item).then(() => true, (error) => { fail(error); return false; }))) return updateBadge();
        if (belongs(item, filters, aside)) {
            const mark = `.adm-msg[data-id="${CSS.escape(row.dataset.id)}"]`;
            redraw(el, messagesPage(options), [mark]);
            drawDesk(el.querySelector(mark));
        }
        else leave(row, item);
        const counts = await updateBadge();
        if (!counts || !el.isConnected) return;
        data.counts = counts;
        redraw(el, messagesPage(options), ['.adm-chips']);
    }
    function leave(row, item) {
        const next = row.nextElementSibling ?? row.previousElementSibling;
        // Las ventanas devuelven el cursor un momento después de cerrarse: si quedó suelto, también va al siguiente.
        const focused = row.contains(document.activeElement) || document.activeElement === document.body || document.getElementById('adm-dialog').contains(document.activeElement);
        row.remove();
        data.feedback = data.feedback.filter((other) => other !== item);
        data.total -= 1;
        if (!next) return refresh();
        redraw(el, messagesPage(options), ['.adm-result']);
        if (focused) setTimeout(() => next.querySelector('summary').focus());
    }

    list.addEventListener('submit', async (event) => {
        event.preventDefault();
        const row = event.target.closest('[data-id]');
        const item = itemOf(row);
        let wanted = '';
        if (!(await submitForm(event.target, async ({ status }) => { wanted = status; await update(item, { status, admin_note: noteOf(row) }); }))) return;
        if (item.status === wanted) toast(tr('Mensaje actualizado.', 'Message updated.'));
        else toast(tr('Guardado. El mensaje sigue resuelto: otra persona del equipo ya lo resolvió.', 'Saved. The message stays resolved: someone else on the team already resolved it.'), false, 'info');
        changed(row, item);
    });

    const replyByMail = (button, row, item) => composeMail(button, {
        title: tr('Responder', 'Reply'), to: item.email, name: item.name, subject: replySubject(item), fixed: true, quote: item.message, done: tr('Marcar el mensaje como resuelto', 'Mark the message as resolved'), feedback: item.id
    }, (done) => {
        item.replied_at = new Date().toISOString();
        if (done) item.status = 'resolved';
        changed(row, item);
    });

    function replyInChat(row, item) {
        const clientId = crypto.randomUUID(); // un doble clic no la envía dos veces
        dialog(chatReplyForm(item), {
            onSubmit: async ({ body, done }) => {
                if (!body.trim()) throw Object.assign(new Error(tr('Escribe la respuesta.', 'Write the reply.')), { details: { field: 'body' } });
                const sent = await Chats.replyFeedback(item.id, { body, done, clientId });
                Object.assign(item, { answered_at: new Date().toISOString(), chat_id: sent.chat?.id ?? item.chat_id, status: done ? 'resolved' : item.status });
                toast(done ? tr('Respuesta enviada y mensaje resuelto.', 'Reply sent and message resolved.') : tr('Respuesta enviada.', 'Reply sent.'));
                changed(row, item);
            }
        });
    }

    list.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button || button.type === 'submit') return;
        const row = button.closest('[data-id]');
        const item = itemOf(row);
        if (button.matches('[data-seen]')) return busy(button, async () => { await Handoffs.seen(button.dataset.seen); item.desk.handoff.seen = true; await changed(row, item); });
        if (button.matches('[data-chat]')) return replyInChat(row, item);
        if (button.matches('[data-reply]')) return replyByMail(button, row, item);
        if (button.matches('[data-status]')) return busy(button, async () => {
            await update(item, { status: button.dataset.status, admin_note: noteOf(row) });
            if (item.status !== button.dataset.status) toast(tr('Otra persona del equipo ya resolvió este mensaje.', 'Someone else on the team already resolved this message.'), false, 'info');
            else toast({ read: tr('El mensaje quedó como leído.', 'Message marked as read.'), resolved: tr('Mensaje resuelto.', 'Message resolved.') }[item.status]);
            await changed(row, item);
        });
        if (button.matches('[data-escalate]')) return busy(button, async () => {
            const moved = async (answer, resolved = false) => { Object.assign(item, { escalated_at: answer.escalated_at, desk: answer.desk ?? item.desk, ...(resolved ? { status: 'resolved' } : {}) }); await changed(row, item); };
            if (button.dataset.escalate === 'yes') return passOn(targetOf(item), moved);
            const { handoff } = item.desk ?? {};
            if (can('mail') && handoff?.open && !handoff.mine) return handBack(targetOf(item), handoff, moved);
            const answer = await Handoffs.settle('feedback', item.id);
            toast(tr('El mensaje ya no está entre los de la administración.', 'The message is no longer with the administrators.'));
            return moved(answer);
        });
        if (!button.matches('[data-delete]') || !(await confirmAction(tr('Se borrará el mensaje. Esto no se puede deshacer.', 'The message will be deleted. This can’t be undone.'), { label: tr('Borrar mensaje', 'Delete message'), title: tr('¿Borrar el mensaje?', 'Delete the message?') }))) return;
        if (!(await busy(button, async () => { await Feedback.remove(item.id); return true; }))) return;
        toast(tr('Mensaje borrado.', 'Message deleted.'));
        leave(row, item);
        updateBadge();
    });
    // Desde el inicio se abre directo un mensaje (?abrir=<id>).
    if (query.get('abrir')) setTimeout(() => list.querySelector('.adm-msg[open]')?.scrollIntoView({ block: 'center' }));
    bindFilters(el, 'mensajes');
}
