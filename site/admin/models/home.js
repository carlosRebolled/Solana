// Modelo de lo que se arma para la portada: opiniones de estudiantes, preguntas frecuentes y testimonios.
import { request, id, query, paged } from './api.js';
import { used } from '../core/filters.js';
import { Settings } from './site.js';

export const Reviews = {
    // Filtros: view (pending, published, hidden, private), course y q. Trae también `counts` y la nota media de cada curso (`courses`).
    list: ({ page = 1, ...filters } = {}) => paged((number) => request('GET', `/api/admin/reviews${query({ ...used(filters), page: number })}`), page),
    // `updated_at`: la fecha de la opinión que se leyó. Si la persona la cambió después, no se publica sin verla.
    decide: ({ id: reviewId, updated_at }, status) => request('PUT', `/api/admin/reviews/${id(reviewId)}`, { status, updated_at })
};

export const Home = {
    all: async () => (await Settings.get()).settings,
    // `key`: faq o testimonials. `value` null: vuelve a lo original. `before`: lo guardado que mostraba la página.
    save: async (key, value, before) => (await Settings.save(key, value, before ?? null)).value ?? null
};
