// Controlador del blog: lista, escribir, editar y borrar artículos.
import { refresh } from '../core/events.js';
import { toast, busy, dialog, confirmAction } from '../core/ui.js';
import { session } from '../core/state.js';
import { Posts } from '../models/blog.js';
import { Courses, Media } from '../models/catalog.js';
import { blogPage, postForm } from '../views/blog.js';

export async function index({ el }) {
    const [posts, courses, images] = await Promise.all([Posts.all(), Courses.all(), Media.imageNames()]);
    el.innerHTML = blogPage({ posts, me: session.me });

    const edit = async (summary) => {
        const post = summary ? await Posts.find(summary.id) : null;
        dialog(postForm(post, { images, courses }), {
            wide: true,
            onSubmit: async (data) => {
                await Posts.save(post, data);
                toast(data.status === 'published' ? 'Artículo publicado.' : 'Borrador guardado.');
                refresh();
            }
        });
    };

    el.querySelector('#new-post').addEventListener('click', () => edit());
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('button');
        const row = event.target.closest('[data-post]');
        if (!button || !row) return;
        const post = posts.find((item) => item.id === row.dataset.post);
        if (button.matches('[data-edit]')) return busy(button, () => edit(post));
        if (button.matches('[data-delete]') && (await confirmAction(`Se borrará el artículo «${post.title_es}». No se puede deshacer.`))) {
            await busy(button, async () => { await Posts.remove(post.id); toast('Artículo borrado.'); refresh(); });
        }
    });
}
