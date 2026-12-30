// Biblioteca de fuentes y rendimiento del blog en la demostración: las mismas reglas que SourceController del servidor.
import { lazyExamples, load, newId, withExamples } from './store.js';
import { topics } from '../../../js/posts.js';
import { ORIGINS, checksInput, cites, readPerformance } from '../../../js/source-rules.js';
import { isMonth, monthBefore, pastMonth, thisMonth } from '../../../js/months.js';

const daysAgo = (days) => new Date(Date.now() - days * 864e5).toISOString();
lazyExamples({
    library_sources: (tr) => [
        { id: 'demo-b1', title: tr('Ejemplo: aprendizaje al aire libre en primaria', 'Example: outdoor learning in primary school'), author: tr('Instituto Ejemplo', 'Example Institute'), year: 2024, url: 'https://www.example.org/outdoor-learning', origin: 'primary', topic: 'educacion', supports: tr('Ejemplo: página 12, atención en los grupos que salieron cada semana', 'Example: page 12, attention in groups that went out every week'), checks: 'author,date,references,method,relevant,traceable', author_name: tr('Colaborador de ejemplo', 'Example collaborator'), updated_at: daysAgo(6) },
        { id: 'demo-b2', title: tr('Ejemplo: guía de seguridad en senderos', 'Example: trail safety guide'), author: '', year: null, url: 'https://www.example.org/trail-guide', origin: 'institutional', topic: 'habilidades', supports: '', checks: 'relevant,method', author_name: tr('Colaborador de ejemplo', 'Example collaborator'), updated_at: daysAgo(2) }
    ],
    post_performance: (tr, data) => data.posts.filter((post) => post.status === 'published').slice(0, 3)
        .flatMap((post, index) => [[pastMonth(), 0], [monthBefore(pastMonth()), 1]].map(([month, older]) => ({ post_id: post.id, month, clicks: [18, 1, 6][index] - older * 2 + older * index, impressions: [420, 310, 95][index] - older * 30, position: [6.2, 8.4, 13.1][index] })))
});

export function blogLibraryRoutes({ route, authorize, fail, notFound, conflict, commit, text, oneOf, integer, checkVersion }) {
    const all = () => withExamples('library_sources');
    const input = (body) => {
        const url = text(body.url, 'url', { max: 500 });
        if (url && !/^https:\/\/[^\s]+\.[^\s]+$/.test(url)) fail(400, 'Escribe la dirección completa, con https://.', 'url');
        return {
            title: text(body.title, 'title', { min: 3, max: 300, required: true }), author: text(body.author, 'author', { max: 200 }), year: integer(body.year, 'year', { min: 1800, max: new Date().getFullYear() + 1, nullable: true }), url,
            origin: body.origin ? oneOf(body.origin, ORIGINS.map(([key]) => key), 'origin') : '', topic: body.topic ? oneOf(body.topic, Object.keys(topics), 'topic') : '', supports: text(body.supports, 'supports', { max: 1000 }), checks: checksInput(body)
        };
    };
    const ensureNew = (url, id) => { const same = url && all().find((row) => row.url === url && row.id !== id); if (same) conflict(`Esa dirección ya está en la biblioteca: «${same.title}».`, 'url'); };

    route('GET', '/api/admin/sources', () => { authorize('blog'); return { sources: all().map((source) => ({ ...source, posts: load().posts.filter((post) => cites(post, source)).map(({ id, title_es, title_en }) => ({ id, title_es, title_en })) })) }; });
    route('POST', '/api/admin/sources', (params, body) => {
        const user = authorize('blog');
        const data = input(body);
        ensureNew(data.url);
        const id = newId('b');
        all().unshift({ id, ...data, author_name: user.full_name, updated_at: new Date().toISOString() });
        commit(user, 'source.create', id, { title: data.title });
        return { id };
    });
    route('PUT', '/api/admin/sources/:id', ({ id }, body) => {
        const user = authorize('blog');
        const row = all().find((item) => item.id === id) ?? notFound('Fuente no encontrada.');
        const data = input(body);
        ensureNew(data.url, id);
        checkVersion(row, body);
        Object.assign(row, data, { updated_at: new Date().toISOString() });
        commit(user, 'source.update', id, { title: data.title });
        return { ok: true };
    });
    route('DELETE', '/api/admin/sources/:id', ({ id }) => {
        const user = authorize('blog');
        const row = all().find((item) => item.id === id) ?? notFound('Fuente no encontrada.');
        all().splice(all().indexOf(row), 1);
        commit(user, 'source.delete', id, { title: row.title });
        return { ok: true };
    });
    route('GET', '/api/admin/performance', (params, body, query) => {
        authorize('blog');
        const rows = withExamples('post_performance');
        const months = [...new Set(rows.map((row) => row.month))].sort().reverse();
        const month = months.includes(query.get('month')) ? query.get('month') : months[0] ?? pastMonth();
        const of = (id, when) => rows.find((row) => row.post_id === id && row.month === when);
        const posts = load().posts.filter((post) => post.status === 'published' && !(post.published_at > new Date().toISOString())).map((post) => {
            const found = of(post.id, month);
            return { id: post.id, title_es: post.title_es, title_en: post.title_en, keyword: post.keyword ?? '', published_at: post.published_at, updated_at: post.updated_at, clicks: found?.clicks ?? null, impressions: found?.impressions ?? null, position: found?.position ?? null, clicks_before: of(post.id, monthBefore(month))?.clicks ?? null };
        }).sort((a, b) => (b.clicks ?? -1) - (a.clicks ?? -1));
        return { month, months, posts };
    });
    route('PUT', '/api/admin/performance', (params, body) => {
        const user = authorize('blog');
        if (!isMonth(body.month) || body.month > thisMonth()) fail(400, 'Elige un mes que ya empezó.', 'month');
        const rows = readPerformance(text(body.file, 'file', { max: 900000, required: true }));
        if (!rows) fail(400, 'Ese archivo no es el de páginas de Search Console. Debe traer clics, impresiones y posición.', 'file');
        if (!rows.length) fail(400, 'El archivo no trae ningún artículo del blog.', 'file');
        const data = withExamples('post_performance');
        load().post_performance = [...data.filter((row) => row.month !== body.month), ...rows.filter((row) => load().posts.some((post) => post.id === row.post_id)).map((row) => ({ ...row, month: body.month }))];
        commit(user, 'post.performance', body.month, { rows: rows.length });
        return { ok: true, month: body.month, rows: rows.length };
    });
}
