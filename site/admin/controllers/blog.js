// Controlador del blog: lista, escribir, editar y borrar artículos.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, openWith, confirmAction, formData, startList, bindListSearch, bindFilters, bindRowMenus, keepAddress } from '../core/ui.js';
import { listUrl, readFilters } from '../core/filters.js';
import { session } from '../core/state.js';
import { environment } from '../../js/environment.js';
import { Posts } from '../models/blog.js';
import { Courses, Media } from '../models/catalog.js';
import { blogPage, postForm, postPreview, imageLine, insertParagraph, POST_FILTERS } from '../views/blog.js';
import { bindPickers } from './media.js';

// «#/blog?editar=<id>» abre ese artículo.
export async function index({ el, query }) {
    startList(el, 'Blog');
    const filters = readFilters(query, POST_FILTERS);
    const [posts, courses, images, logos] = await Promise.all([Posts.all(), Courses.all(), Media.images(), Media.logos()]);
    el.innerHTML = blogPage({ posts, me: session.me, demo: !environment.backend, filters });
    bindListSearch(el);
    bindRowMenus(el);
    bindFilters(el, 'blog');

    const edit = (post) => {
        const other = post?.author_id && post.author_id !== session.me.id ? posts.find((item) => item.id === post.id)?.author_name ?? 'otra persona' : '';
        const box = dialog(postForm(post, { images, courses, logos, other }), {
            wide: true,
            onSubmit: async (data) => {
                if (post?.status === 'published' && data.status === 'draft' && !(await confirmAction('Dejará de verse en el sitio y su enlace dará error hasta que lo publiques otra vez.', { label: 'Pasar a borrador', danger: false, title: '¿Quitarlo del sitio?' }))) throw Object.assign(new Error('No se hizo ningún cambio.'), { code: 'cancelled' });
                // Con la fecha del último cambio, el servidor avisa si alguien más editó el artículo mientras tanto.
                await Posts.save(post, { ...data, updated_at: post?.updated_at });
                toast(data.status === 'published' ? 'Artículo publicado.' : 'Borrador guardado.');
                refresh();
            }
        });
        setupImageInsert(box.querySelector('form'));
        setupPreview(box.querySelector('form'));
        bindPickers(box);
    };

    const button = el.querySelector('#new-post');
    button.addEventListener('click', () => edit());
    if (query.get('editar')) {
        // La dirección vuelve a ser la de la lista: al guardar o recargar no se abre otra vez.
        keepAddress(listUrl('blog', filters));
        openWith(button, () => Posts.find(query.get('editar')), edit);
    }
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const row = event.target.closest('[data-post]');
        if (!button || !row) return;
        const post = posts.find((item) => item.id === row.dataset.post);
        if (button.matches('[data-edit]')) return openWith(button, () => Posts.find(post.id), edit);
        if (button.matches('[data-delete]') && (await confirmAction(`Se borrará el artículo «${post.title_es}». No se puede deshacer.`, { label: 'Borrar artículo', title: '¿Borrar el artículo?' }))) {
            await busy(button, async () => { await Posts.remove(post.id); toast('Artículo borrado.'); refresh(); });
        }
    });
}

// «Ver cómo queda»: se abre dentro de la misma ventana, así no se pierde lo escrito, y sigue lo que se escribe.
function setupPreview(form) {
    const button = form.querySelector('[data-preview]');
    const area = form.querySelector('#post-preview');
    const draw = () => { if (!area.hidden) area.innerHTML = postPreview(formData(form)); };
    button.addEventListener('click', () => {
        area.hidden = !area.hidden;
        button.setAttribute('aria-expanded', String(!area.hidden));
        button.textContent = area.hidden ? 'Ver cómo queda' : 'Ocultar vista previa';
        draw();
    });
    form.addEventListener('change', draw);
}

// «Insertar imagen»: escribe la línea de la imagen en el texto (español o inglés) en el que se escribió
// por última vez, donde estaba el cursor.
function setupImageInsert(form) {
    const bodies = [form.elements.body_es, form.elements.body_en];
    let target = bodies[0];
    for (const body of bodies) body.addEventListener('focus', () => { target = body; });
    form.querySelector('[data-insert-image]').addEventListener('click', () => {
        const name = form.querySelector('[data-image-name]').value;
        const caption = form.querySelector('[data-image-caption]');
        if (!name) return;
        const { text, cursor } = insertParagraph(target.value, target.selectionStart ?? target.value.length, imageLine(name, caption.value));
        target.value = text;
        target.focus();
        target.setSelectionRange(cursor, cursor);
        caption.value = '';
        toast('Imagen agregada al texto.');
    });
}
