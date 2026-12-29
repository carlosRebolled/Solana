// Controlador del inicio del panel: lo que hay por hacer, según lo que puede cada cuenta.
import { Organizations } from '../models/organizations.js';
import { can, session } from '../core/state.js';
import { CREATE } from '../core/actions.js';
import { bindPlot } from '../core/charts.js';
import { busy, redraw } from '../core/ui.js';
import { coverCounts, pendingOf } from '../core/course-missing.js';
import { environment } from '../../js/environment.js';
import { popNumber } from '../../js/feel.js';
import { Stats, Settings, Feedback } from '../models/site.js';
import { Courses } from '../models/catalog.js';
import { Posts } from '../models/blog.js';
import { Chats } from '../models/chat.js';
import { Calls } from '../models/calls.js';
import { Desk } from '../models/team.js';
import { bindTeamCards } from './team.js';
import { dashboardPage, warnings } from '../views/dashboard.js';
import { inLang } from '../core/language.js';

const GUIDE = 'solara-admin-guide';
const guideSeen = () => { try { return localStorage.getItem(GUIDE) === 'closed'; } catch { return false; } };

// El periodo de las cifras, como se dejó la última vez.
const PERIOD = 'solara-admin-days';
const savedDays = () => { try { const days = Number(localStorage.getItem(PERIOD)); return [7, 30, 90].includes(days) ? days : 30; } catch { return 30; } };

// Cursos sin archivar con algo pendiente. El precio solo lo pone quien puede.
function incomplete(courses) {
    const covers = coverCounts(courses);
    return courses.map((course) => ({ ...course, missing: pendingOf(course, covers, can('pricing')) })).filter((course) => course.missing.length);
}
const mine = (posts) => posts.filter((post) => post.author_id === session.me.id)
    .sort((a, b) => (b.status === 'draft') - (a.status === 'draft') || String(b.updated_at ?? b.published_at ?? '').localeCompare(String(a.updated_at ?? a.published_at ?? '')));

export async function show({ el }) {
    // Si una de estas listas falla, el inicio sale igual sin esa tarjeta.
    const load = (permission, ask) => (can(permission) ? ask().catch((error) => { if (error.status === 401) throw error; return null; }) : null);
    const [stats, settings, courses, posts, chats, messages, team, calls, organizations] = await Promise.all([
        Stats.get(savedDays()), can('settings') ? Settings.get() : null, load('catalog', Courses.all), load('blog', Posts.all),
        load('chat', () => Chats.list({ state: 'waiting', q: '', page: 1 })), load('feedback', () => Feedback.list({ status: 'open' })), load('team', Desk.get),
        load('calls', () => Calls.list({ view: 'requests', q: '', page: 1 })), load('sales', Organizations.all)
    ]);
    const draw = (figures) => dashboardPage({
        name: session.me.name, stats: figures, pending: warnings(stats, settings, calls), actions: CREATE.filter((action) => can(action.permission)), demo: !environment.backend, permissions: session.permissions, guideOpen: !guideSeen(),
        work: { team, chats, messages, calls, advice: organizations?.filter((row) => row.cases_waiting || row.consents_waiting), submissions: can('coursework') ? stats.coursework : null, courses: courses && incomplete(courses), posts: posts && mine(posts), titles: new Map((courses ?? []).map((course) => [course.id, inLang(course)])) }
    });
    el.innerHTML = draw(stats);
    bindPlot(el);
    bindTeamCards(el, team);
    // Otro periodo: cambian solo las cifras y la gráfica, sin mover la página ni el cursor.
    el.addEventListener('click', async ({ target }) => {
        const button = target.closest('#school-period [data-days]');
        if (!button || button.getAttribute('aria-pressed') === 'true') return;
        const figures = await busy(button, () => Stats.get(Number(button.dataset.days)));
        if (!figures || !el.isConnected) return;
        try { localStorage.setItem(PERIOD, String(figures.days)); } catch { /* sin almacenamiento, la próxima vez salen 30 días */ }
        const texts = () => [...el.querySelectorAll('#school-numbers .adm-stat > strong')];
        const before = texts().map((node) => node.textContent);
        redraw(el, draw(figures), ['#today-line', '#school-period', '#school-numbers', '#daily-sales']);
        // Solo se mueven las cifras que cambiaron con el periodo.
        texts().forEach((node, index) => { const now = node.textContent; if (before[index] && before[index] !== now) { node.textContent = before[index]; popNumber(node, now); } });
        bindPlot(el.querySelector('#daily-sales'));
    });
    // Abierto la primera vez; después, como se dejó.
    el.querySelector('#role-guide')?.addEventListener('toggle', ({ target }) => { try { localStorage.setItem(GUIDE, target.open ? 'open' : 'closed'); } catch { /* sin almacenamiento, sale abierto */ } });
}
