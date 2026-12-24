// Páginas del sitio que salen de la base de datos (la ficha de un curso y un artículo) y el mapa del sitio, para que los
// buscadores vean lo que hay ahora en el panel y no lo que había al generar las páginas fijas.
import { publicCatalog } from './CatalogService.js';
import { Course } from '../models/Course.js';
import { Post } from '../models/Post.js';
import { articleHead, courseHead, SITE } from '../views/pageHead.js';
import { addressOfPost } from '../../../site/js/posts.js';
import { slugify } from '../../../site/js/slug.js';
import { currentFaq, faqChanged, faqData, faqHtml } from '../../../site/js/home-content.js';
import { Setting } from '../models/Setting.js';
import { canPay } from '../lib/buyable.js';
import { environmentOf } from '../config/environment.js';

// Curso o artículo que no existe o ya no se muestra al público.
const MISSING = { missing: true };
const generalPage = (id) => `${SITE}/curso?curso=${id}`;

export async function articlePage(env, id) {
    const post = id ? await Post.findPublished(env.DB, id) : null;
    return post ? { head: articleHead(post) } : MISSING;
}

// `fixed` es la página generada del curso ({ lang, path }); sin ella, la ficha general (curso.html).
export async function coursePage(env, id, fixed = null) {
    const { courses, englishCourses, schools } = await publicCatalog(env);
    const course = courses.find((entry) => entry.id === id);
    if (!course) return MISSING;
    const lang = fixed?.lang ?? 'en';
    const topic = schools.find((entry) => entry.topic === course.topic);
    const [title, description] = lang === 'en' ? englishCourses[id] : [course.title, course.description];
    return {
        head: courseHead({ course, english: englishCourses[id], topic }, { lang, url: fixed ? `${SITE}${fixed.path}` : generalPage(id) }),
        // Lo que está escrito en la página fija y pudo cambiar en el panel, por el id de su elemento.
        texts: { 'course-title': title, 'course-description': description, ...prices(course, lang) }
    };
}

// Preguntas de la portada: las del panel y con la respuesta que vale hoy (con o sin pagos), para quien no usa JavaScript y para los
// buscadores. `blocks`: HTML por el id de su elemento. Con pagos simulados y sin cambios se queda lo que trae la página.
export async function homePage(env) {
    const settings = await Setting.all(env.DB);
    const questions = currentFaq(settings);
    const paySoon = !canPay(env);
    return { blocks: { 'faq-data': faqData(questions, { paySoon }), ...(faqChanged(settings) || !environmentOf(env).demoPayments ? { faq: faqHtml(questions, { paySoon }) } : {}) } };
}

// El mismo texto que pone el sitio (price en site/js/ui.js).
function priceText({ state, price }, lang) {
    const tr = (es, en) => (lang === 'en' ? en : es);
    if (state === 'soon') return tr('Próximamente', 'Coming soon');
    if (!price) return price === 0 ? tr('Gratis', 'Free') : tr('Por confirmar', 'To be confirmed');
    const digits = Number.isInteger(price) ? 0 : 2;
    return new Intl.NumberFormat(tr('es-CR', 'en-US'), { style: 'currency', currency: 'USD', currencyDisplay: 'code', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(price);
}
const prices = (course, lang) => Object.fromEntries(['course-price', 'buy-price', 'sticky-price'].map((id) => [id, priceText(course, lang)]));

// Curso visible cuyo título en inglés da ese nombre de página (courses/<nombre>), o null.
export async function courseForEnglishPage(env, name) {
    return (await Course.visible(env.DB)).find((course) => slugify(course.title_en) === name)?.id ?? null;
}

// El mapa fijo (site/sitemap.xml) sin los cursos que ya no se muestran, con los artículos y los cursos sin página fija.
export async function sitemap(env, xml) {
    const [courses, posts] = await Promise.all([Course.visible(env.DB), Post.publishedDates(env.DB)]);
    const shown = new Set(courses.map((course) => course.id));
    const fixed = new Set();
    const kept = xml.replace(/ *<url>[\s\S]*?<\/url>\n?/g, (entry) => {
        const id = entry.match(/<!-- curso: ([a-z0-9-]+) -->/)?.[1];
        if (id) fixed.add(id);
        return !id || shown.has(id) ? entry : '';
    });
    const entry = (address, date) => `  <url>\n    <loc>${address}</loc>\n    <lastmod>${date.slice(0, 10)}</lastmod>\n  </url>\n`;
    const added = [
        ...courses.filter((course) => !fixed.has(course.id)).map((course) => entry(generalPage(course.id), course.updated_at)),
        ...posts.map((post) => entry(`${SITE}/articles/${addressOfPost(post.id)}`, post.updated_at))
    ];
    return kept.replace('</urlset>', `${added.join('')}</urlset>`);
}
