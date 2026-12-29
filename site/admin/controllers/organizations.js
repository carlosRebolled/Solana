// Controlador de organizaciones: lista, crear, editar, ver el equipo, invitar a quien dirige y borrar.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, sheet, openWith, confirmAction, startList, bindListSearch, bindFilters, bindRowMenus, bindCopy } from '../core/ui.js';
import { endOfDay, expiryNote, schoolDay } from '../core/format.js';
import { Organizations } from '../models/organizations.js';
import { Courses } from '../models/catalog.js';
import { tr } from '../core/language.js';
import { PLANS } from '../../js/organization-plans.js';
import { organizationAdvice, supportForm, supportTime } from '../views/advice.js';
import { inviteResult, organizationDetail, organizationForm, organizationsPage, planEnd } from '../views/organizations.js';

const showInvite = ({ invited, already }) => {
    if (already.length) return toast(tr('Esa persona ya dirige esta organización.', 'That person is already a director here.'), false, 'info');
    dialog(inviteResult(invited[0]));
    bindCopy(document.querySelector('.adm-invite-link'));
};

// Al elegir un plan se proponen sus asientos y, en el piloto, su fecha de fin. Lo que ya se escribió a mano no se toca.
function suggest(form) {
    const { plan, seats, ends_at: ends } = form.elements;
    const typed = new Set();
    for (const input of [seats, ends]) input.addEventListener('input', () => typed.add(input));
    const fill = () => {
        if (!typed.has(seats)) seats.value = PLANS[plan.value].seats;
        if (!typed.has(ends)) ends.value = planEnd(plan.value);
    };
    plan.addEventListener('change', fill);
}

// Cuántas consultas esperan respuesta, para el número del menú: se pide con los demás y cambia al abrir la lista.
let onCount = null;
const countAdvice = (list) => onCount?.(list.reduce((sum, row) => sum + (row.cases_waiting ?? 0), 0));
export function watchAdvice(tell) {
    onCount = tell;
    Organizations.all().then(countAdvice, () => { /* sin el número, el menú funciona igual */ });
}

function openAdvice(organization, advice) {
    dialog(organizationAdvice(organization, advice), { wide: true, onSubmit: async ({ case: caseId, ...values }) => {
        await Organizations.reply(organization.id, caseId, values);
        toast(tr('Respuesta enviada. Le llega en su campus, sin correo.', 'Reply sent. It reaches them in their campus, with no email.'));
        refresh();
    } });
    // Cambiar el tiempo va en una ventana encima: lo que se está respondiendo abajo no se pierde.
    const bindTime = () => document.querySelector('#advice-time [data-support]').addEventListener('click', () => sheet(supportForm(advice.limit), { onSubmit: async ({ minutes }) => {
        advice.limit = minutes === '' ? null : Number(minutes);
        await Organizations.setSupport(organization.id, advice.limit);
        toast(tr('Tiempo de consultas guardado.', 'Question time saved.'));
        document.querySelector('#advice-time').outerHTML = supportTime(advice);
        bindTime();
    } }));
    bindTime();
}

export async function index({ el, query }) {
    startList(el, tr('Organizaciones', 'Organizations'));
    const [list, courses] = await Promise.all([Organizations.all(), Courses.all()]);
    countAdvice(list);
    el.innerHTML = organizationsPage({ organizations: list, state: query.get('estado') ?? '' });

    const edit = (organization) => {
        const box = dialog(organizationForm(organization, courses), {
            wide: true,
            onSubmit: async ({ director, ...values }) => {
                const result = await Organizations.save(organization, { ...values, ends_at: endOfDay(values.ends_at), courses: [...box.querySelectorAll('[data-track-course]:checked')].map((input) => input.value) });
                toast((organization ? tr('Organización guardada.', 'Organization saved.') : tr('Organización creada.', 'Organization created.')) + expiryNote(values.ends_at));
                refresh();
                if (!director?.trim()) return;
                // La organización ya quedó creada: si la invitación falla se dice y se repite desde «Ver equipo».
                try { showInvite(await Organizations.inviteDirector(result.id, director)); } catch (error) { toast(tr(`La organización quedó creada, pero no la invitación: ${error.message}`, `The organization was created, but the invitation wasn’t: ${error.message}`), true); }
            }
        });
        if (!organization) suggest(document.querySelector('dialog[open] form'));
    };
    el.querySelector('#new-organization').addEventListener('click', () => edit());
    el.querySelector('tbody').addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const id = event.target.closest('[data-organization]')?.dataset.organization;
        if (!button || !id) return;
        const organization = list.find((item) => item.id === id);
        if (button.matches('[data-edit]')) return edit(organization);
        if (button.matches('[data-advice]')) return openWith(button, () => Organizations.advice(id), (advice) => openAdvice(organization, advice));
        if (button.matches('[data-detail]')) return openWith(button, () => Organizations.find(id), (detail) => {
            dialog(organizationDetail(detail, courses), { onSubmit: async ({ email }) => { showInvite(await Organizations.inviteDirector(id, email)); refresh(); } });
            document.querySelectorAll('#organization-links, #organization-invitations').forEach(bindCopy);
        });
        if (button.matches('[data-delete]') && await confirmAction(tr(`Se borrará ${organization.name}. Si alguien ya entró a su equipo, solo se desactiva y su historial se conserva.`, `${organization.name} will be deleted. If anyone has already joined its team, it will only be deactivated and its history will be kept.`), { label: tr('Borrar organización', 'Delete organization'), title: tr('¿Borrar la organización?', 'Delete the organization?') })) {
            await busy(button, async () => { const result = await Organizations.remove(id); toast(result.disabled ? tr('Organización desactivada (ya tenía equipo).', 'Organization deactivated (it already had a team).') : tr('Organización borrada.', 'Organization deleted.')); refresh(); });
        }
    });
    bindRowMenus(el);
    bindCopy(el.querySelector('tbody'));
    if (!list.length) return;
    bindListSearch(el);
    bindFilters(el, 'organizaciones');
}
