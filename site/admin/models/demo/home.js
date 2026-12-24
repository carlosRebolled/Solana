// Opiniones, preguntas y testimonios de la portada en la demostración: las mismas rutas y reglas que ReviewController y settingRequests
// del servidor. Las opiniones que se escriben en el campus de demostración también llegan aquí (se guardan en este navegador). Los ejemplos están en store.js.
import { load, withExamples } from './store.js';
import { MAX_QUESTIONS, MAX_TESTIMONIALS } from '../../../js/home-content.js';

const KEY = 'solara-demo-reviews'; // la misma de site/js/rewards.js
const VIEWS = { pending: (row) => row.publish_ok && row.status === 'new', published: (row) => row.status === 'published', hidden: (row) => row.publish_ok && row.status === 'hidden', private: (row) => !row.publish_ok };
const fromCampus = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };

// `tools`: las utilidades de server.js (permisos, validación, registro). Devuelve cómo se valida cada ajuste nuevo.
export function homeRoutes({ route, authorize, fail, notFound, conflict, stale, commit, now, text, paginate, page, matches, userName, titles, ABILITIES }) {
    const all = (data) => [
        ...Object.entries(fromCampus()).map(([course_id, row]) => ({
            id: `campus-${course_id}`, user_id: 'demo', course_id, rating: row.rating, body: row.text, language: row.language ?? 'en', publish_ok: Boolean(row.publish), signature: row.signature ?? 'none', signed_as: row.signed_as ?? '',
            status: row.status ?? 'new', decided_by: row.decided_by ?? null, decided_at: row.decided_at ?? null, rewarded: true, created_at: row.date, updated_at: row.date
        })), ...withExamples('reviews')
    ];
    const full = (data, row) => { const { title_es, title_en } = data.courses.find((course) => course.id === row.course_id) ?? {}; return { ...row, name: userName(data, row.user_id)?.full_name ?? '', ...titles(data, row.course_id, 'course_title'), title_es, title_en, decider: userName(data, row.decided_by)?.full_name ?? null }; };

    route('GET', '/api/admin/reviews', (params, body, query) => {
        const user = authorize('feedback');
        const data = load();
        const rows = all(data).filter((row) => data.courses.some((course) => course.id === row.course_id)).map((row) => full(data, row));
        const [view, course, q] = ['view', 'course', 'q'].map((name) => (query.get(name) ?? '').trim());
        const found = rows.filter((row) => (!VIEWS[view] || VIEWS[view](row)) && (!course || row.course_id === course) && matches(q, row.name, row.body, row.title_es, row.title_en))
            .sort((a, b) => (view === 'pending' ? 1 : -1) * String(a.updated_at).localeCompare(String(b.updated_at)));
        const { rows: reviews, ...pages } = paginate(found, page(query));
        const courses = [...new Set(rows.map((row) => row.course_id))].map((id) => {
            const mine = rows.filter((row) => row.course_id === id);
            return { id, title_es: mine[0].title_es, title_en: mine[0].title_en, total: mine.length, average: Math.round((mine.reduce((sum, row) => sum + row.rating, 0) / mine.length) * 10) / 10 };
        });
        return {
            reviews: reviews.map(({ title_es, title_en, decided_by, user_id, ...row }) => ({ ...row, ...(ABILITIES.users(user) && user_id !== 'demo' ? { user_id } : {}) })), ...pages,
            counts: { total: rows.length, ...Object.fromEntries(Object.entries(VIEWS).map(([name, test]) => [name, rows.filter(test).length])) }, courses
        };
    });
    route('PUT', '/api/admin/reviews/:id', ({ id }, body) => {
        const user = authorize('settings');
        const row = all(load()).find((item) => item.id === id) ?? notFound('Opinión no encontrada.');
        if (!['published', 'hidden'].includes(body.status)) fail(400, '«status» debe ser uno de: published, hidden.', 'status');
        if (body.status === 'published' && !row.publish_ok) conflict('Esta persona no dio permiso para publicar su opinión.');
        if (body.updated_at !== row.updated_at) stale();
        const decision = { status: body.status, decided_by: user.id, decided_at: now() };
        if (id.startsWith('campus-')) {
            const saved = fromCampus();
            Object.assign(saved[row.course_id], decision);
            localStorage.setItem(KEY, JSON.stringify(saved));
        } else Object.assign(row, decision);
        commit(user, body.status === 'published' ? 'review.publish' : 'review.hide', id, { course: row.course_id });
        return { ok: true, status: body.status, decided_at: decision.decided_at };
    });

    // Un texto en los dos idiomas: basta con uno. Igual que bothTexts en server/src/requests/site.js.
    const both = (value, field, { min = 0, max, required = true }) => {
        const [en, es] = ['en', 'es'].map((language) => { const found = text(value?.[language], `${field}_${language}`, { max }); return found ? text(found, `${field}_${language}`, { min, max }) : ''; });
        if (!en && !es) return required ? text('', `${field}_en`, { required: true }) : null;
        return { es: es || en, en: en || es };
    };
    const list = (value, field, max, tooMany, item) => {
        if (value === null || value === undefined) return null;
        if (!Array.isArray(value)) fail(400, 'La lista no es válida.', field);
        if (value.length > max) fail(400, tooMany, field);
        return value.map(item);
    };
    return {
        faq: (value) => {
            const items = list(value, 'faq', MAX_QUESTIONS, 'Ya hay demasiadas preguntas. Quita una antes de agregar otra.', (item) => ({ q: both(item?.q, 'q', { min: 5, max: 200 }), a: both(item?.a, 'a', { min: 5, max: 1000 }), soon: both(item?.soon, 'soon', { max: 1000, required: false }) }));
            if (items && !items.length) fail(400, 'Deja al menos una pregunta: el menú y el buscador del sitio llevan ahí.', 'faq');
            return items;
        },
        testimonials: (value) => list(value, 'testimonials', MAX_TESTIMONIALS, 'Ya hay demasiados testimonios. Quita uno antes de agregar otro.', (item) => ({
            quote: both(item?.quote, 'quote', { min: 10, max: 400 }), who: both(item?.who, 'who', { min: 2, max: 80 }), context: both(item?.context, 'context', { max: 80, required: false }) ?? { es: '', en: '' }, example: item?.example !== false
        }))
    };
}

// Lo que queda en el registro: cuántos hay, no lo que dicen.
export const homeDetail = (key, value) => (!value ? { original: true } : key === 'faq' ? { questions: value.length } : { testimonials: value.length, examples: value.filter((item) => item.example).length });
export const reviewName = (data, id, language) => {
    const row = withExamples('reviews').find((item) => item.id === id);
    const course = data.courses.find((item) => item.id === (row?.course_id ?? id.replace('campus-', '')));
    return [data.users.find((user) => user.id === row?.user_id)?.full_name, course?.[`title_${language}`]].filter(Boolean).join(' · ') || null;
};
