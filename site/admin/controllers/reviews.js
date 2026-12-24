// Controlador de «Mensajes → Opiniones»: revisar, publicar en la portada y retirar.
import { environment } from '../../js/environment.js';
import { can } from '../core/state.js';
import { refresh } from '../core/events.js';
import { readFilters } from '../core/filters.js';
import { bindFilters, busy, toast } from '../core/ui.js';
import { tr } from '../core/language.js';
import { Reviews } from '../models/home.js';
import { REVIEW_FILTERS, reviewQuery, reviewsPage } from '../views/reviews.js';

export async function index({ el, query }) {
    const filters = readFilters(query, REVIEW_FILTERS);
    const data = await Reviews.list({ ...reviewQuery(filters), page: Number(query.get('page')) || 1 });
    el.innerHTML = reviewsPage({ data, filters, canPublish: can('settings'), demo: !environment.backend });
    el.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-decide]');
        if (!button) return;
        const review = data.reviews.find((item) => item.id === button.closest('[data-id]').dataset.id);
        const { decide } = button.dataset;
        const saved = await busy(button, () => Reviews.decide(review, decide).catch((error) => { if (error.code === 'stale') refresh(); throw error; }));
        if (!saved) return;
        toast(decide === 'published' ? tr('Opinión publicada. Se ve en la portada en menos de un minuto.', 'Review published. It appears on the home page in less than a minute.')
            : review.status === 'published' ? tr('La opinión ya no sale en la portada.', 'The review is no longer on the home page.') : tr('La opinión no se publicará. Puedes cambiarlo cuando quieras.', 'The review won’t be published. You can change this any time.'));
        refresh();
    });
    bindFilters(el, 'mensajes');
}
