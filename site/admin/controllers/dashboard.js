// Controlador del inicio del panel: lo que hay por hacer, según lo que puede cada cuenta.
import { can, session } from '../core/state.js';
import { CREATE } from '../core/actions.js';
import { bindPlot } from '../core/charts.js';
import { coverCounts, pendingOf } from '../core/course-missing.js';
import { environment } from '../../js/environment.js';
import { Stats, Settings, Feedback } from '../models/site.js';
import { Courses } from '../models/catalog.js';
import { Posts } from '../models/blog.js';
import { Chats } from '../models/chat.js';
import { dashboardPage, warnings } from '../views/dashboard.js';
import { inLang } from '../core/language.js';

const GUIDE = 'solara-admin-guide';
const guideSeen = () => { try { return localStorage.getItem(GUIDE) === 'closed'; } catch { return false; } };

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
    const [stats, settings, courses, posts, chats, messages] = await Promise.all([
        Stats.get(), can('settings') ? Settings.get() : null, load('catalog', Courses.all), load('blog', Posts.all),
        load('chat', () => Chats.list({ state: 'waiting', q: '', page: 1 })), load('feedback', () => Feedback.list({ status: 'open' }))
    ]);
    el.innerHTML = dashboardPage({
        name: session.me.name, stats, pending: warnings(stats, settings), actions: CREATE.filter((action) => can(action.permission)), demo: !environment.backend, permissions: session.permissions, guideOpen: !guideSeen(),
        work: { chats, messages, courses: courses && incomplete(courses), posts: posts && mine(posts), titles: new Map((courses ?? []).map((course) => [course.id, inLang(course)])) }
    });
    bindPlot(el);
    // Abierto la primera vez; después, como se dejó.
    el.querySelector('#role-guide')?.addEventListener('toggle', ({ target }) => { try { localStorage.setItem(GUIDE, target.open ? 'open' : 'closed'); } catch { /* sin almacenamiento, sale abierto */ } });
}
