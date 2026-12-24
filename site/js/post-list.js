// Artículos publicados del blog, en corto (título, resumen, foto y minutos), para sugerir lecturas fuera del blog: la ficha de un
// curso que todavía no abre y las escuelas sin cursos. Se piden solo cuando hacen falta. Si no se pueden cargar, no hay sugerencias.
import { backend } from './data.js';

let loading = null;
export function publishedPosts() {
    loading ??= (async () => {
        try {
            const { staticPosts, parseBody, blockText } = await import('./posts.js');
            // Los mismos minutos que dice el blog: unas 200 palabras por minuto (editorial.js → readingTime).
            const entry = ([title, excerpt, body]) => {
                const text = parseBody(body ?? '').flatMap(([heading, blocks]) => [heading, ...blocks.map(blockText)]).join(' ');
                return { title, excerpt, minutes: Math.max(1, Math.round(`${title} ${excerpt} ${text}`.split(/\s+/).length / 200)) };
            };
            if (!backend) return staticPosts.map((post) => ({ id: post.id, topic: post.topic, image: post.image, course: post.course ?? null, date: post.date, es: entry(post.es), en: entry(post.en) }));
            const response = await fetch('/api/posts', { credentials: 'same-origin', headers: { 'X-Solara': '1' } });
            if (!response.ok) return [];
            return (await response.json()).posts.map((post) => ({
                id: post.id, topic: post.topic, image: post.image, course: post.course_id ?? null, date: post.published_at ?? '',
                es: entry([post.title_es, post.excerpt_es, post.body_es]),
                en: entry([post.title_en || post.title_es, post.excerpt_en || post.excerpt_es, post.body_en || post.body_es])
            }));
        } catch {
            return [];
        }
    })();
    return loading;
}
export const postHref = (id) => `./articulo.html?post=${encodeURIComponent(id)}`;
