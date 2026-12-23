// Controlador del blog: lista, escribir, editar y borrar artículos.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, openWith, confirmAction, formData, bindListSearch } from '../core/ui.js';
import { session } from '../core/state.js';
import { environment } from '../../js/environment.js';
import { Posts } from '../models/blog.js';
import { Courses, Media } from '../models/catalog.js';
import { blogPage, postForm, postPreview, imageLine, insertParagraph } from '../views/blog.js';
import { bindPickers } from './media.js';

export async function index({ el }) {
    const [posts, courses, images, logos] = await Promise.all([Posts.all(), Courses.all(), Media.imageNames(), Media.logos()]);
    el.innerHTML = blogPage({ posts, me: session.me, demo: !environment.backend });
    bindListSearch(el);

    const edit = (post) => {
        const box = dialog(postForm(post, { images, courses, logos }), {
            wide: true,
            onSubmit: async (data) => {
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

    el.querySelector('#new-post').addEventListener('click', () => edit());
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const row = event.target.closest('[data-post]');
        if (!button || !row) return;
        const post = posts.find((item) => item.id === row.dataset.post);
        if (button.matches('[data-edit]')) return openWith(button, () => Posts.find(post.id), edit);
        if (button.matches('[data-delete]') && (await confirmAction(`Se borrará el artículo «${post.title_es}». No se puede deshacer.`, { label: 'Borrar artículo' }))) {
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
