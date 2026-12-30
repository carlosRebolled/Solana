// Controlador del blog: lista, escribir, editar y borrar artículos.
import { refresh } from '../core/events.js';
import { toast, toastCard, busy, dialog, openWith, confirmAction, formData, startList, bindListSearch, bindFilters, bindRowMenus, keepAddress } from '../core/ui.js';
import { listUrl, readFilters } from '../core/filters.js';
import { session } from '../core/state.js';
import { environment } from '../../js/environment.js';
import { Posts, Sources } from '../models/blog.js';
import { libraryPage, performancePage } from './blog-library.js';
import { addCitation } from '../../js/source-rules.js';
import { Courses, Media } from '../models/catalog.js';
import { blogPage, readyList, postForm, postPreview, imageLine, insertParagraph, POST_FILTERS } from '../views/blog.js';
import { bindPickers } from './media.js';
import { openDesk } from './team.js';
import { reschedule, saySchedule } from './schedule.js';
import { postmark, scheduleText } from '../views/schedule.js';
import { keepDraft } from '../core/drafts.js';
import { bindAddress } from '../core/address.js';
import { esc } from '../core/format.js';
import { POST_AHEAD, isLive, isWaiting } from '../../js/schedule-rules.js';
import { tr, inLang } from '../core/language.js';

// Lo que se acaba de publicar o programar, con su matasellos y el enlace para verlo.
function announce(id, publishedAt) {
    const ahead = isWaiting({ status: 'published', published_at: publishedAt });
    toastCard({
        title: ahead ? tr('Artículo programado.', 'Post scheduled.') : tr('Artículo publicado.', 'Post published.'), art: postmark(publishedAt, { ahead }),
        html: ahead ? tr(`Sale solo el ${esc(scheduleText(publishedAt))}, hora de Costa Rica.`, `It goes live on its own on ${esc(scheduleText(publishedAt))}, Costa Rica time.`)
            : environment.backend ? `<a href="./article.html?post=${encodeURIComponent(id)}" target="_blank" rel="noopener">${tr('Verlo en el sitio', 'View it on the site')}</a>` : tr('En la demostración no sale en el blog del sitio.', 'In the demo, it doesn’t appear on the site’s blog.')
    });
}
const askUnpublish = () => confirmAction(tr('Dejará de verse en el sitio y su enlace dará error hasta que lo publiques otra vez.', 'It will no longer appear on the site, and its link will show an error until you publish it again.'), { label: tr('Pasar a borrador', 'Change to draft'), danger: false, title: tr('¿Quitarlo del sitio?', 'Take it off the site?') });

// «#/blog?edit=<id>» abre ese artículo; «?new=1», uno nuevo; «?date=<id>», la ventana para cambiar cuándo sale.
export async function index({ el, query }) {
    startList(el, 'Blog');
    const filters = readFilters(query, POST_FILTERS);
    if (query.get('ver') === 'fuentes') return libraryPage({ el, query });
    if (query.get('ver') === 'rendimiento') return performancePage({ el, query });
    const [posts, courses, images, logos, sources] = await Promise.all([Posts.all(), Courses.all(), Media.images(), Media.logos(), Sources.all()]);
    el.innerHTML = blogPage({ posts, me: session.me, demo: !environment.backend, filters });
    bindListSearch(el);
    bindRowMenus(el);
    bindFilters(el, 'blog');

    const edit = (post) => {
        const other = post?.author_id && post.author_id !== session.me.id ? posts.find((item) => item.id === post.id)?.author_name ?? tr('otra persona', 'someone else') : '';
        const box = dialog(postForm(post, { images, courses, logos, other, sources }), {
            wide: true,
            onSubmit: async (data) => {
                if (isLive(post) && data.status === 'draft' && !(await askUnpublish())) throw Object.assign(new Error(tr('No se hizo ningún cambio.', 'No changes were made.')), { code: 'cancelled' });
                // Con la fecha del último cambio, el servidor avisa si alguien más editó el artículo mientras tanto.
                const saved = await Posts.save(post, { ...data, updated_at: post?.updated_at });
                if (data.status === 'draft') toast(tr('Borrador guardado.', 'Draft saved.'));
                else if (isLive(post)) toast(tr('Cambios guardados. Ya se ven en el sitio.', 'Changes saved. They’re live on the site.'));
                else announce(post?.id ?? saved.id, saved.published_at);
                refresh();
            }
        });
        const form = box.querySelector('form');
        setupImageInsert(form);
        setupSources(form, sources);
        setupPreview(form);
        setupReady(form);
        setupSchedule(form);
        bindPickers(box);
        bindAddress(form);
        keepDraft(form, { name: `post:${post?.id ?? 'new'}` });
    };

    // Cambia el estado o la fecha de un artículo programado sin abrir el formulario entero.
    const change = async (id, data) => { const post = await Posts.find(id); return Posts.save(post, { ...post, ...data }); };
    const backToDraft = async (id) => {
        if (!(await confirmAction(tr('No saldrá en esa fecha. Queda en borrador, con todo lo escrito.', 'It won’t go live on that date. It stays as a draft, with everything you wrote.'), { label: tr('Dejarlo en borrador', 'Turn it into a draft'), danger: false, title: tr('¿Cancelar la publicación?', 'Cancel the scheduled post?') }))) return false;
        await change(id, { status: 'draft' });
        toast(tr('Quedó en borrador.', 'It’s a draft again.'));
        refresh();
        return true;
    };
    const editDate = (post) => reschedule({
        title: tr('Cambiar cuándo sale', 'Change when it goes live'), name: inLang(post), iso: post.published_at, ahead: POST_AHEAD, cancel: tr('Dejarlo en borrador', 'Turn into a draft'),
        save: async (data) => { announce(post.id, (await change(post.id, { ...data, status: 'scheduled' })).published_at); refresh(); },
        stop: () => backToDraft(post.id)
    });

    const button = el.querySelector('#new-post');
    button.addEventListener('click', () => edit());
    if (query.get('editar')) {
        // La dirección vuelve a ser la de la lista: al guardar o recargar no se abre otra vez.
        keepAddress(listUrl('blog', filters));
        openWith(button, () => Posts.find(query.get('editar')), edit);
    } else if (query.get('fecha')) {
        const post = posts.find((item) => item.id === query.get('fecha'));
        keepAddress(listUrl('blog', filters));
        if (isWaiting(post)) editDate(post);
    }
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const row = event.target.closest('[data-post]');
        if (!button || !row) return;
        const post = posts.find((item) => item.id === row.dataset.post);
        if (button.matches('[data-notes]')) return openDesk(button, { type: 'post', id: post.id, name: inLang(post) }, () => refresh());
        if (button.matches('[data-edit]')) return openWith(button, () => Posts.find(post.id), edit);
        if (button.matches('[data-date]')) return editDate(post);
        if (button.matches('[data-unschedule]')) return busy(button, () => backToDraft(post.id));
        if (button.matches('[data-now]')) {
            if (!(await confirmAction(tr(`«${inLang(post)}» saldrá en el sitio ahora mismo, sin esperar a su fecha.`, `“${inLang(post)}” will go live on the site right now, without waiting for its date.`), { label: tr('Publicar ahora', 'Publish now'), danger: false, title: tr('¿Publicarlo ahora?', 'Publish it now?') }))) return;
            return busy(button, async () => { announce(post.id, (await change(post.id, { status: 'published' })).published_at); refresh(); });
        }
        if (button.matches('[data-duplicate]')) {
            if (!(await confirmAction(tr(`Se crea un borrador con los textos, la portada, el tema y el curso de «${inLang(post)}». No se copian la fecha ni las notas del equipo.`, `This creates a draft with the texts, cover, topic and course of “${inLang(post)}”. The date and the team’s notes aren’t copied.`), { label: tr('Crear la copia', 'Create the copy'), danger: false, title: tr('¿Duplicar el artículo?', 'Duplicate the post?') }))) return;
            return busy(button, async () => {
                const { id } = await Posts.duplicate(post.id);
                toast(tr('Copia creada, en borrador.', 'Copy created, as a draft.'));
                location.hash = `#/blog?edit=${encodeURIComponent(id)}`;
            });
        }
        if (button.matches('[data-delete]') && (await confirmAction(tr(`Se borrará el artículo «${inLang(post)}». No se puede deshacer.`, `The post “${inLang(post)}” will be deleted. This can’t be undone.`), { label: tr('Borrar artículo', 'Delete post'), title: tr('¿Borrar el artículo?', 'Delete the post?') }))) {
            await busy(button, async () => { await Posts.remove(post.id); toast(tr('Artículo borrado.', 'Post deleted.')); refresh(); });
        }
    });
}

// Lo elegido en la biblioteca se agrega a «Fuentes», una sola vez.
function setupSources(form, sources) {
    form.querySelector('[data-add-source]')?.addEventListener('click', () => {
        const source = sources.find((item) => item.id === form.querySelector('[data-source-pick]').value);
        if (!source) return;
        const box = form.elements.sources;
        const text = addCitation(box.value, source);
        if (text === box.value) return toast(tr('Ese artículo ya la cita.', 'This post already cites it.'));
        box.value = text;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        toast(tr('Fuente agregada.', 'Source added.'));
    });
}

// «Antes de publicar» se actualiza con lo que se escribe.
function setupReady(form) {
    const area = form.querySelector('[data-ready]');
    if (!area) return;
    const draw = () => { const html = readyList(formData(form)); if (area.innerHTML !== html) area.innerHTML = html; };
    let waiting;
    form.addEventListener('input', () => { clearTimeout(waiting); waiting = setTimeout(draw, 250); });
    form.addEventListener('change', draw);
}

// El día y la hora salen solo si se elige «Programado».
function setupSchedule(form) {
    const when = form.querySelector('[data-when="scheduled"]');
    if (!when) return;
    const { status } = form.elements;
    const draw = saySchedule(form, { ahead: POST_AHEAD, on: () => status.value === 'scheduled' });
    status.addEventListener('change', () => { when.hidden = status.value !== 'scheduled'; draw(); });
}

// «Ver cómo queda»: se abre al lado (o debajo, si no cabe), dentro de la misma ventana, y sigue lo que se escribe.
function setupPreview(form) {
    const button = form.querySelector('[data-preview]');
    const area = form.querySelector('#post-preview');
    const draw = () => { if (!area.hidden) area.innerHTML = postPreview(formData(form)); };
    button.addEventListener('click', () => {
        area.hidden = !area.hidden;
        button.setAttribute('aria-expanded', String(!area.hidden));
        button.textContent = area.hidden ? tr('Ver cómo queda', 'Preview') : tr('Ocultar vista previa', 'Hide preview');
        form.closest('dialog')?.classList.toggle('is-split', !area.hidden);
        draw();
        if (!area.hidden && area.getBoundingClientRect().top > innerHeight - 200) area.scrollIntoView({ block: 'start' });
    });
    form.closest('dialog')?.classList.remove('is-split');
    form.addEventListener('change', draw);
    let waiting;
    form.addEventListener('input', () => { clearTimeout(waiting); waiting = setTimeout(draw, 250); });
}

// «Insertar imagen»: escribe la línea de la imagen en el texto (inglés o español) en el que se escribió
// por última vez, donde estaba el cursor. Si no se ha escrito en ninguno, en el de inglés.
function setupImageInsert(form) {
    const bodies = [form.elements.body_en, form.elements.body_es];
    let target = bodies[0];
    for (const body of bodies) body.addEventListener('focus', () => { target = body; });
    form.querySelector('[data-insert-image]').addEventListener('click', () => {
        const name = form.querySelector('[data-image-name]').value;
        const caption = form.querySelector('[data-image-caption]');
        if (!name) return;
        const { text, cursor } = insertParagraph(target.value, target.selectionStart ?? target.value.length, imageLine(name, caption.value, target.name === 'body_en' ? 'image' : 'imagen'));
        target.value = text;
        target.focus();
        target.setSelectionRange(cursor, cursor);
        caption.value = '';
        toast(tr('Imagen agregada al texto.', 'Image added to the text.'));
    });
}
