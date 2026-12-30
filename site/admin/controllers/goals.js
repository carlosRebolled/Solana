// Controlador de «Pedidos → Metas del mes».
import { refresh } from '../core/events.js';
import { dialog, toast } from '../core/ui.js';
import { tr } from '../core/language.js';
import { Goals } from '../models/sales.js';
import { goalsForm, goalsView } from '../views/goals.js';
import { isMonth, thisMonth } from '../../js/months.js';

export async function goalsPage({ el, query }) {
    const data = await Goals.of(isMonth(query.get('mes')) ? query.get('mes') : thisMonth());
    el.innerHTML = goalsView(data);
    el.querySelector('[data-edit-goals]').addEventListener('click', () => dialog(goalsForm(data.month, data.goals), { onSubmit: async (values) => {
        await Goals.save(data.month, values);
        toast(tr('Metas guardadas.', 'Goals saved.'));
        refresh();
    } }));
}
