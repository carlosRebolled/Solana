// Controlador de «Organizaciones → Interesadas».
import { refresh } from '../core/events.js';
import { bindFilters, bindListSearch, bindRowMenus, busy, confirmAction, dialog, toast } from '../core/ui.js';
import { readFilters } from '../core/filters.js';
import { tr } from '../core/language.js';
import { keepDraft } from '../core/drafts.js';
import { Prospects } from '../models/organizations.js';
import { exportUrl } from '../models/site.js';
import { PROSPECT_FILTERS, prospectForm, prospectsView } from '../views/prospects.js';
import { fromMessage } from '../../js/prospect-rules.js';

export async function prospectsPage({ el, query }) {
    const [data, url] = await Promise.all([Prospects.all(), exportUrl('prospects')]);
    el.innerHTML = prospectsView({ ...data, filters: readFilters(query, PROSPECT_FILTERS), exportUrl: url });
    bindListSearch(el);
    bindRowMenus(el);
    bindFilters(el, 'organizaciones');
    // `row`: una guardada (con id) o lo que se sacó de un mensaje.
    const edit = (row) => {
        const box = dialog(prospectForm(row, data.team), { wide: true, onSubmit: async (values) => {
            await Prospects.save(row, { ...values, feedback_id: row?.feedback_id });
            toast(tr('Seguimiento guardado.', 'Follow-up saved.'));
            refresh();
        } });
        keepDraft(box.querySelector('form'), { name: `prospect:${row?.id ?? row?.feedback_id ?? 'new'}` });
    };
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if ('newProspect' in button.dataset) return edit();
        if ('followMessage' in button.dataset) return edit(fromMessage(data.waiting.find((item) => item.id === button.closest('[data-waiting]').dataset.waiting)));
        const row = data.prospects.find((item) => item.id === button.closest('[data-prospect]')?.dataset.prospect);
        if (!row) return;
        if ('editProspect' in button.dataset) return edit(row);
        if (!('removeProspect' in button.dataset)) return;
        if (!(await confirmAction(tr(`Se quita «${row.name}» del seguimiento con sus notas. Su mensaje, si lo hay, sigue en Mensajes.`, `“${row.name}” and its notes will be removed from the follow-up. Its message, if any, stays in Messages.`), { label: tr('Quitar', 'Remove') }))) return;
        if (await busy(button, () => Prospects.remove(row.id))) { toast(tr('Se quitó del seguimiento.', 'Removed from the follow-up.')); refresh(); }
    });
}
