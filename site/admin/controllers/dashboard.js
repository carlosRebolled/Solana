// Controlador del inicio del panel.
import { can, session } from '../core/state.js';
import { CREATE } from '../core/actions.js';
import { environment } from '../../js/environment.js';
import { Stats, Settings } from '../models/site.js';
import { dashboardPage, warnings } from '../views/dashboard.js';

export async function show({ el }) {
    const [stats, settings] = await Promise.all([Stats.get(), can('settings') ? Settings.get() : null]);
    el.innerHTML = dashboardPage({ name: session.me.name, stats, pending: warnings(stats, settings), actions: CREATE.filter((action) => can(action.permission)), demo: !environment.backend });
}
